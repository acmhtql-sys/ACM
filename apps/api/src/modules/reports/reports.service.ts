import { prisma } from '../../config/database';
import { AuthenticatedUser } from '../../middleware/auth';
import {
  BorrowStatus,
  StockStatus,
  ItemType,
  InventoryReportItem,
  BorrowReturnReportResponse,
  BorrowReturnReportSummary,
  OverdueLoanItem,
  LowStockAlertItem,
  QueryReportsInput,
  QueryBorrowJournalInput,
  BorrowJournalResponse,
  BorrowJournalSummary,
  BorrowJournalItem,
} from '@acm/shared';

export class ReportsService {
  /**
   * Retrieves detailed inventory valuation report by item, category and stock distribution.
   * Ground truth: Available = max(0, onHand - reserved - quarantined - kitAllocated).
   * Borrowed items are not subtracted twice.
   */
  async getInventoryReport(
    query: QueryReportsInput,
    _currentUser: AuthenticatedUser
  ): Promise<InventoryReportItem[]> {
    const where: any = { isActive: true };

    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }

    if (query.type) {
      where.type = query.type;
    }

    const items = await prisma.item.findMany({
      where,
      include: {
        category: { select: { name: true } },
        stockBalances: true,
      },
      orderBy: { code: 'asc' },
    });

    return items.map((item) => {
      let onHand = 0;
      let reserved = 0;
      let quarantined = 0;
      let kitAllocated = 0;
      let borrowed = 0;

      for (const bal of item.stockBalances) {
        onHand += bal.onHand;
        reserved += bal.reserved;
        quarantined += bal.quarantined;
        kitAllocated += bal.kitAllocated;
        borrowed += bal.borrowed;
      }

      const available = Math.max(0, onHand - reserved - quarantined - kitAllocated);

      let stockStatus = StockStatus.IN_STOCK;
      if (available === 0) {
        stockStatus = StockStatus.OUT_OF_STOCK;
      } else if (available < item.minStockAlert) {
        stockStatus = StockStatus.LOW_STOCK;
      }

      return {
        id: item.id,
        code: item.code,
        name: item.name,
        unit: item.unit,
        type: item.type as unknown as ItemType,
        categoryName: item.category?.name || 'Chưa phân loại',
        onHand,
        reserved,
        quarantined,
        kitAllocated,
        borrowed,
        available,
        minStockAlert: item.minStockAlert,
        stockStatus,
      };
    });
  }

  /**
   * Retrieves comprehensive borrow and return operational statistics.
   * Includes PARTIALLY_RETURNED in active counts and overdue detection.
   */
  async getBorrowReturnReport(_currentUser: AuthenticatedUser): Promise<BorrowReturnReportResponse> {
    const [
      totalRequests,
      approvedCount,
      handedOverCount,
      returnedCount,
      partiallyReturnedCount,
      rejectedCount,
      cancelledCount,
      damagedOrLostDetails,
      overdueRecords,
    ] = await Promise.all([
      prisma.borrowRequest.count(),
      prisma.borrowRequest.count({ where: { status: BorrowStatus.APPROVED } }),
      prisma.borrowRequest.count({ where: { status: BorrowStatus.HANDED_OVER } }),
      prisma.borrowRequest.count({ where: { status: BorrowStatus.RETURNED } }),
      prisma.borrowRequest.count({ where: { status: BorrowStatus.PARTIALLY_RETURNED } }),
      prisma.borrowRequest.count({ where: { status: BorrowStatus.REJECTED } }),
      prisma.borrowRequest.count({ where: { status: BorrowStatus.CANCELLED } }),
      prisma.returnDetail.count({
        where: { condition: { in: ['DAMAGED', 'LOST'] } },
      }),
      prisma.borrowRequest.findMany({
        where: {
          status: { in: [BorrowStatus.HANDED_OVER, BorrowStatus.PARTIALLY_RETURNED] },
          expectedReturnDate: { lt: new Date() },
        },
        include: {
          borrower: { select: { fullName: true, email: true, phoneNumber: true } },
          details: { include: { item: { select: { name: true, code: true } } } },
        },
        orderBy: { expectedReturnDate: 'asc' },
      }),
    ]);

    const activeOrCompleted = handedOverCount + returnedCount + partiallyReturnedCount;
    const returnRatePercent =
      activeOrCompleted > 0 ? Math.round((returnedCount / activeOrCompleted) * 100) : 100;

    const summary: BorrowReturnReportSummary = {
      totalRequests,
      approvedCount,
      handedOverCount,
      returnedCount,
      partiallyReturnedCount,
      rejectedCount,
      cancelledCount,
      overdueCount: overdueRecords.length,
      returnRatePercent,
      damagedOrLostCount: damagedOrLostDetails,
    };

    const now = Date.now();
    const overdueList: OverdueLoanItem[] = overdueRecords.map((r) => ({
      id: r.id,
      requestNumber: r.requestNumber,
      borrowerName: r.borrower?.fullName,
      borrowerEmail: r.borrower?.email,
      borrowerPhone: r.borrower?.phoneNumber,
      purpose: r.purpose,
      expectedBorrowDate: r.expectedBorrowDate,
      expectedReturnDate: r.expectedReturnDate,
      daysOverdue: Math.max(
        1,
        Math.floor((now - new Date(r.expectedReturnDate).getTime()) / (1000 * 3600 * 24))
      ),
      items: r.details.map((d) => ({
        code: d.item?.code,
        name: d.item?.name,
        quantity: d.quantity,
        returnedQuantity: d.returnedQuantity,
      })),
    }));

    return {
      summary,
      overdueList,
    };
  }

  /**
   * Retrieves items whose available quantity is at or below their configured minStockAlert threshold.
   * Sorted by urgency ratio (available / minStockAlert) ascending.
   */
  async getLowStockAlerts(_currentUser: AuthenticatedUser): Promise<LowStockAlertItem[]> {
    const items = await prisma.item.findMany({
      where: { isActive: true },
      include: {
        category: { select: { name: true } },
        stockBalances: true,
      },
    });

    const alerts: LowStockAlertItem[] = [];

    for (const item of items) {
      let onHand = 0;
      let reserved = 0;
      let quarantined = 0;
      let kitAllocated = 0;

      for (const bal of item.stockBalances) {
        onHand += bal.onHand;
        reserved += bal.reserved;
        quarantined += bal.quarantined;
        kitAllocated += bal.kitAllocated;
      }

      const available = Math.max(0, onHand - reserved - quarantined - kitAllocated);

      if (available <= item.minStockAlert) {
        const stockStatus = available === 0 ? StockStatus.OUT_OF_STOCK : StockStatus.LOW_STOCK;
        const urgencyRatio = item.minStockAlert > 0 ? available / item.minStockAlert : 0;

        alerts.push({
          id: item.id,
          code: item.code,
          name: item.name,
          unit: item.unit,
          categoryName: item.category?.name || 'Chưa phân loại',
          onHand,
          available,
          minStockAlert: item.minStockAlert,
          stockStatus,
          urgencyRatio,
        });
      }
    }

    alerts.sort((a, b) => a.urgencyRatio - b.urgencyRatio);
    return alerts;
  }

  /**
   * Phân hệ Nhật ký Mượn - Trả toàn diện:
   * 1. 6 chỉ số KPI: Tổng lượt mượn, Số lần thiếu, Số lần trễ, Tổng LK mượn, Tổng LK trả, LK còn thiếu.
   * 2. Chi tiết nhật ký giao dịch: mã phiếu, người mượn, thời gian, số lượng từng LK, tình trạng, ảnh minh chứng 2 chiều.
   * 3. Phân loại trạng thái chuẩn xác, bộ lọc thời gian & vi phạm.
   */
  async getBorrowJournal(
    query: QueryBorrowJournalInput,
    currentUser: AuthenticatedUser
  ): Promise<BorrowJournalResponse> {
    const now = new Date();
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 100);
    const skip = (page - 1) * limit;

    // RBAC: Học sinh chỉ xem nhật ký của chính mình
    const isStudent = currentUser.role === 'STUDENT';
    const effectiveBorrowerId = isStudent ? currentUser.id : query.borrowerId;

    // Tính toán 6 chỉ số KPI tổng thể (không gộp số lượt giao dịch và số lượng linh kiện)
    const baseWhere: any = {};
    if (effectiveBorrowerId) {
      baseWhere.borrowerId = effectiveBorrowerId;
    }

    // Lấy tất cả phiếu phát sinh bàn giao/hoàn trả để tính KPI chính xác
    const allDispatched = await prisma.borrowRequest.findMany({
      where: {
        ...baseWhere,
        status: { in: [BorrowStatus.HANDED_OVER, BorrowStatus.RETURNED, BorrowStatus.PARTIALLY_RETURNED] },
      },
      include: {
        details: true,
      },
    });

    const totalLoans = allDispatched.length;
    let missingIncidentsCount = 0;
    let overdueCount = 0;
    let totalUnitsBorrowed = 0;
    let totalUnitsReturned = 0;

    for (const loan of allDispatched) {
      let loanBorrowed = 0;
      let loanReturned = 0;
      for (const d of loan.details) {
        loanBorrowed += d.quantity;
        loanReturned += d.returnedQuantity || 0;
      }
      totalUnitsBorrowed += loanBorrowed;
      totalUnitsReturned += loanReturned;

      // Đánh giá vi phạm thiếu linh kiện
      if (loan.status === BorrowStatus.PARTIALLY_RETURNED || loanReturned < loanBorrowed) {
        missingIncidentsCount++;
      }

      // Đánh giá vi phạm trễ hạn
      const isCurrentlyOverdue =
        (loan.status === BorrowStatus.HANDED_OVER || loan.status === BorrowStatus.PARTIALLY_RETURNED) &&
        Boolean(loan.expectedReturnDate && now.getTime() > new Date(loan.expectedReturnDate).getTime());
      const isReturnedLate =
        Boolean(loan.actualReturnDate && loan.expectedReturnDate && new Date(loan.actualReturnDate).getTime() > new Date(loan.expectedReturnDate).getTime());

      if (isCurrentlyOverdue || isReturnedLate) {
        overdueCount++;
      }
    }

    const totalUnitsMissing = Math.max(0, totalUnitsBorrowed - totalUnitsReturned);

    const summary: BorrowJournalSummary = {
      totalLoans,
      missingIncidentsCount,
      overdueCount,
      totalUnitsBorrowed,
      totalUnitsReturned,
      totalUnitsMissing,
    };

    // Xây dựng điều kiện lọc cho danh sách
    const filterWhere: any = {};
    if (effectiveBorrowerId) {
      filterWhere.borrowerId = effectiveBorrowerId;
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      filterWhere.OR = [
        { requestNumber: { contains: term, mode: 'insensitive' } },
        { borrower: { fullName: { contains: term, mode: 'insensitive' } } },
        { borrower: { email: { contains: term, mode: 'insensitive' } } },
        { purpose: { contains: term, mode: 'insensitive' } },
        { details: { some: { item: { name: { contains: term, mode: 'insensitive' } } } } },
        { details: { some: { item: { code: { contains: term, mode: 'insensitive' } } } } },
      ];
    }

    if (query.startDate) {
      const start = new Date(query.startDate);
      if (!isNaN(start.getTime())) {
        filterWhere.createdAt = { ...(filterWhere.createdAt || {}), gte: start };
      }
    }

    if (query.endDate) {
      const end = new Date(query.endDate);
      if (!isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        filterWhere.createdAt = { ...(filterWhere.createdAt || {}), lte: end };
      }
    }

    if (query.status) {
      if (query.status === 'OVERDUE') {
        filterWhere.status = { in: [BorrowStatus.HANDED_OVER, BorrowStatus.PARTIALLY_RETURNED] };
        filterWhere.expectedReturnDate = { lt: now };
      } else if (query.status === 'PARTIALLY_RETURNED_OVERDUE') {
        filterWhere.status = BorrowStatus.PARTIALLY_RETURNED;
        filterWhere.expectedReturnDate = { lt: now };
      } else if (Object.values(BorrowStatus).includes(query.status as BorrowStatus)) {
        filterWhere.status = query.status as BorrowStatus;
      }
    }

    if (query.hasViolation) {
      filterWhere.OR = [
        { status: BorrowStatus.PARTIALLY_RETURNED },
        {
          status: { in: [BorrowStatus.HANDED_OVER, BorrowStatus.PARTIALLY_RETURNED] },
          expectedReturnDate: { lt: now },
        },
      ];
    }

    const [totalRecords, records] = await Promise.all([
      prisma.borrowRequest.count({ where: filterWhere }),
      prisma.borrowRequest.findMany({
        where: filterWhere,
        include: {
          borrower: {
            select: { id: true, fullName: true, email: true, phoneNumber: true, studentOrStaffId: true },
          },
          approver: {
            select: { id: true, fullName: true, email: true },
          },
          details: {
            include: {
              item: { select: { id: true, code: true, name: true, unit: true } },
            },
          },
          returnTransactions: {
            include: {
              receiver: { select: { id: true, fullName: true, email: true } },
              details: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    const items: BorrowJournalItem[] = records.map((r) => {
      let borrowedUnits = 0;
      let returnedUnits = 0;

      const itemDetails = r.details.map((d) => {
        const bQty = d.quantity;
        const rQty = d.returnedQuantity || 0;
        const mQty = Math.max(0, bQty - rQty);
        borrowedUnits += bQty;
        returnedUnits += rQty;

        // Tìm condition từ return detail nếu có
        let condition = 'GOOD';
        for (const rt of r.returnTransactions) {
          const matched = rt.details.find((rd) => rd.itemId === d.itemId);
          if (matched) {
            condition = matched.condition;
            break;
          }
        }

        return {
          id: d.id,
          itemId: d.itemId,
          itemCode: d.item?.code || '',
          itemName: d.item?.name || '',
          unit: d.item?.unit || 'cái',
          borrowedQuantity: bQty,
          returnedQuantity: rQty,
          missingQuantity: mQty,
          condition,
          notes: d.notes,
        };
      });

      const totalMissing = Math.max(0, borrowedUnits - returnedUnits);
      const isOverdue =
        (r.status === BorrowStatus.HANDED_OVER || r.status === BorrowStatus.PARTIALLY_RETURNED) &&
        Boolean(r.expectedReturnDate && now.getTime() > new Date(r.expectedReturnDate).getTime());
      const hasMissing = totalMissing > 0 && r.status !== BorrowStatus.PENDING && r.status !== BorrowStatus.CANCELLED;

      // Xác định trạng thái nghiệp vụ chuẩn xác
      let statusKey = r.status as string;
      let statusLabel = 'Đang xử lý';

      if (r.status === BorrowStatus.PENDING) {
        statusKey = 'PENDING';
        statusLabel = 'Chờ xác nhận';
      } else if (r.status === BorrowStatus.APPROVED) {
        statusKey = 'APPROVED';
        statusLabel = 'Đã duyệt (Chờ nhận)';
      } else if (r.status === BorrowStatus.HANDED_OVER) {
        if (isOverdue) {
          statusKey = 'OVERDUE';
          statusLabel = 'Trả trễ hạn (Đang mượn)';
        } else {
          statusKey = 'HANDED_OVER';
          statusLabel = 'Đang mượn';
        }
      } else if (r.status === BorrowStatus.PARTIALLY_RETURNED) {
        if (isOverdue) {
          statusKey = 'PARTIALLY_RETURNED_OVERDUE';
          statusLabel = 'Trả thiếu & trễ hạn';
        } else {
          statusKey = 'PARTIALLY_RETURNED';
          statusLabel = 'Trả thiếu linh kiện';
        }
      } else if (r.status === BorrowStatus.RETURNED) {
        const isLate = Boolean(
          r.actualReturnDate &&
          r.expectedReturnDate &&
          new Date(r.actualReturnDate).getTime() > new Date(r.expectedReturnDate).getTime()
        );
        if (isLate) {
          statusKey = 'RETURNED_OVERDUE';
          statusLabel = 'Đã trả đủ (Trễ hạn)';
        } else {
          statusKey = 'RETURNED';
          statusLabel = 'Đã trả đầy đủ';
        }
      } else if (r.status === BorrowStatus.CANCELLED) {
        statusKey = 'CANCELLED';
        statusLabel = 'Đã hủy phiếu';
      } else if (r.status === BorrowStatus.REJECTED) {
        statusKey = 'REJECTED';
        statusLabel = 'Đã từ chối';
      }

      const latestReturn = r.returnTransactions[0];

      return {
        id: r.id,
        requestNumber: r.requestNumber,
        borrower: {
          id: r.borrower.id,
          fullName: r.borrower.fullName,
          email: r.borrower.email,
          phoneNumber: r.borrower.phoneNumber,
          studentOrStaffId: r.borrower.studentOrStaffId,
        },
        borrowedAt: r.actualBorrowDate || r.createdAt,
        expectedReturnDate: r.expectedReturnDate,
        actualReturnDate: r.actualReturnDate || latestReturn?.createdAt || null,
        items: itemDetails,
        totalBorrowed: borrowedUnits,
        totalReturned: returnedUnits,
        totalMissing,
        status: statusKey,
        statusLabel,
        isOverdue,
        hasMissing,
        approver: r.approver ? { fullName: r.approver.fullName, email: r.approver.email } : null,
        receiver: latestReturn?.receiver
          ? { fullName: latestReturn.receiver.fullName, email: latestReturn.receiver.email }
          : null,
        handoverPhotoUrl: r.handoverPhotoUrl || null,
        returnPhotoUrl: latestReturn?.evidencePhotoUrl || null,
        notes: r.notes || null,
        createdAt: r.createdAt,
      };
    });

    return {
      summary,
      items,
      pagination: {
        page,
        limit,
        totalItems: totalRecords,
        totalPages: Math.ceil(totalRecords / limit) || 1,
        hasNextPage: page < (Math.ceil(totalRecords / limit) || 1),
        hasPrevPage: page > 1,
      },
    };
  }
}

export const reportsService = new ReportsService();
