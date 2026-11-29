import { prisma } from '../../config/database';
import { AppError } from '../../shared/AppError';
import { AuthenticatedUser } from '../../middleware/auth';
import {
  UserRole,
  StockTransactionType,
  ProposeDisposalInput,
  ApproveDisposalInput,
  ExecuteDisposalInput,
  QueryDisposalInput,
  DisposalRecordResponse,
  PaginationMeta,
} from '@acm/shared';

export class DisposalService {
  /**
   * Sinh mã phiếu thanh lý DSP-YYYYMMDD-XXXX
   */
  private async generateRecordNumber(): Promise<string> {
    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
    const prefix = `DSP-${dateStr}-`;

    const count = await prisma.disposalRecord.count({
      where: {
        recordNumber: { startsWith: prefix },
      },
    });

    const sequence = String(count + 1).padStart(4, '0');
    return `${prefix}${sequence}`;
  }

  /**
   * Bước 1: Đề xuất xử lý hàng tồn / hư hỏng
   * RBAC: ADMIN, LAB_MANAGER, TECHNICIAN
   */
  async proposeDisposal(
    input: ProposeDisposalInput,
    currentUser: AuthenticatedUser
  ): Promise<DisposalRecordResponse> {
    if (
      currentUser.role !== UserRole.ADMIN &&
      currentUser.role !== UserRole.LAB_MANAGER &&
      currentUser.role !== UserRole.TECHNICIAN
    ) {
      throw new AppError('Chỉ Quản trị viên, Quản lý Lab hoặc Kỹ thuật viên mới có quyền đề xuất thanh lý', 403);
    }

    const item = await prisma.item.findUnique({ where: { id: input.itemId } });
    if (!item) {
      throw new AppError('Linh kiện không tồn tại', 404);
    }

    const location = await prisma.location.findUnique({ where: { id: input.locationId } });
    if (!location) {
      throw new AppError('Vị trí kho không tồn tại', 404);
    }

    // Kiểm tra số dư tồn kho tại vị trí
    const balance = await prisma.stockBalance.findUnique({
      where: {
        itemId_locationId: {
          itemId: input.itemId,
          locationId: input.locationId,
        },
      },
    });

    const onHand = balance?.onHand || 0;
    const committed = (balance?.reserved || 0) + (balance?.quarantined || 0) + (balance?.kitAllocated || 0);
    const available = Math.max(0, onHand - committed);

    if (onHand < input.quantity) {
      throw new AppError(
        `Số lượng đề xuất (${input.quantity}) vượt quá tồn thực tế tại vị trí (${onHand})`,
        400
      );
    }

    const recordNumber = await this.generateRecordNumber();

    const record = await prisma.disposalRecord.create({
      data: {
        recordNumber,
        itemId: input.itemId,
        locationId: input.locationId,
        quantity: input.quantity,
        condition: input.condition as any,
        reason: input.reason.trim(),
        method: input.method?.trim() || null,
        evidenceUrl: input.evidenceUrl || null,
        status: 'PROPOSED',
        proposedById: currentUser.id,
      },
      include: {
        item: { select: { id: true, code: true, name: true, unit: true } },
        location: { select: { id: true, code: true, name: true, type: true } },
        proposedBy: { select: { id: true, fullName: true, email: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'PROPOSE_DISPOSAL',
        entity: 'DisposalRecord',
        entityId: record.id,
        newValue: { recordNumber, quantity: input.quantity, reason: input.reason },
      },
    });

    return record as any;
  }

  /**
   * Bước 2: Kiểm tra và xác nhận (Phê duyệt / Từ chối / Yêu cầu kiểm tra lại)
   * RBAC: ADMIN, LAB_MANAGER
   */
  async approveDisposal(
    id: string,
    input: ApproveDisposalInput,
    currentUser: AuthenticatedUser
  ): Promise<DisposalRecordResponse> {
    if (currentUser.role !== UserRole.ADMIN && currentUser.role !== UserRole.LAB_MANAGER) {
      throw new AppError('Chỉ Quản trị viên hoặc Quản lý Lab mới có quyền duyệt đề xuất thanh lý', 403);
    }

    const record = await prisma.disposalRecord.findUnique({ where: { id } });
    if (!record) {
      throw new AppError('Phiếu đề xuất thanh lý không tồn tại', 404);
    }

    if (record.status !== 'PROPOSED') {
      throw new AppError(`Chỉ có thể phê duyệt phiếu ở trạng thái Chờ xử lý (PROPOSED). Hiện tại: ${record.status}`, 400);
    }

    let newStatus: any = 'PROPOSED';
    let notes = input.notes?.trim() || null;

    if (input.decision === 'APPROVE') {
      newStatus = 'APPROVED';
    } else if (input.decision === 'REJECT') {
      newStatus = 'REJECTED';
    } else if (input.decision === 'REQUEST_REINSPECTION') {
      newStatus = 'PROPOSED';
      notes = `[Yêu cầu kiểm tra bổ sung]: ${notes || 'Cần đánh giá lại tình trạng thực tế'}`;
    }

    const updated = await prisma.disposalRecord.update({
      where: { id },
      data: {
        status: newStatus,
        approvedById: currentUser.id,
        approvalNotes: notes,
        approvedAt: new Date(),
      },
      include: {
        item: { select: { id: true, code: true, name: true, unit: true } },
        location: { select: { id: true, code: true, name: true, type: true } },
        proposedBy: { select: { id: true, fullName: true, email: true } },
        approvedBy: { select: { id: true, fullName: true, email: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: `DISPOSAL_${input.decision}`,
        entity: 'DisposalRecord',
        entityId: id,
        oldValue: { status: record.status },
        newValue: { status: newStatus, notes },
      },
    });

    return updated as any;
  }

  /**
   * Bước 3 & 4: Thực hiện thanh lý, cập nhật tồn kho & lưu lịch sử
   * Nguyên tắc:
   * - Chỉ thực hiện khi đã duyệt (APPROVED)
   * - Không thanh lý số lượng lớn hơn thực tế
   * - Không xóa dữ liệu linh kiện gốc
   * - Cập nhật OnHand và tạo StockMovement đối soát
   * RBAC: ADMIN, LAB_MANAGER
   */
  async executeDisposal(
    id: string,
    input: ExecuteDisposalInput,
    currentUser: AuthenticatedUser
  ): Promise<DisposalRecordResponse> {
    if (currentUser.role !== UserRole.ADMIN && currentUser.role !== UserRole.LAB_MANAGER) {
      throw new AppError('Chỉ Quản trị viên hoặc Quản lý Lab mới có quyền xác nhận thực hiện thanh lý', 403);
    }

    const record = await prisma.disposalRecord.findUnique({
      where: { id },
      include: { item: true, location: true },
    });

    if (!record) {
      throw new AppError('Phiếu thanh lý không tồn tại', 404);
    }

    if (record.status !== 'APPROVED') {
      throw new AppError('Chỉ có thể thực hiện thanh lý đối với phiếu đã được phê duyệt (APPROVED)', 400);
    }

    if (input.actualQuantity > record.quantity) {
      throw new AppError(
        `Số lượng thanh lý thực tế (${input.actualQuantity}) không được lớn hơn số lượng đã duyệt (${record.quantity})`,
        400
      );
    }

    // Transaction an toàn để trừ kho OnHand và ghi StockMovement
    const result = await prisma.$transaction(async (tx) => {
      const balance = await tx.stockBalance.findUnique({
        where: {
          itemId_locationId: {
            itemId: record.itemId,
            locationId: record.locationId,
          },
        },
      });

      if (!balance || balance.onHand < input.actualQuantity) {
        throw new AppError(
          `Tồn thực tế tại kho (${balance?.onHand || 0}) không đủ để thanh lý ${input.actualQuantity} sản phẩm`,
          400
        );
      }

      const onHandBefore = balance.onHand;
      const onHandAfter = onHandBefore - input.actualQuantity;

      // Cập nhật OnHand
      await tx.stockBalance.update({
        where: { id: balance.id },
        data: { onHand: onHandAfter },
      });

      // Ghi sổ biến động StockMovement
      await tx.stockMovement.create({
        data: {
          itemId: record.itemId,
          locationId: record.locationId,
          type: StockTransactionType.ADJUSTMENT,
          quantityDelta: -input.actualQuantity,
          onHandBefore,
          onHandAfter,
          referenceType: 'DISPOSAL',
          referenceId: record.id,
          reason: `Thanh lý hàng tồn / hỏng: ${record.reason} (Phương án: ${input.method})`,
          createdById: currentUser.id,
        },
      });

      // Cập nhật trạng thái phiếu thanh lý sang COMPLETED
      const completedRecord = await tx.disposalRecord.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          quantity: input.actualQuantity,
          method: input.method.trim(),
          executionNotes: input.notes?.trim() || null,
          evidenceUrl: input.evidenceUrl || record.evidenceUrl,
          executedById: currentUser.id,
          executedAt: new Date(),
        },
        include: {
          item: { select: { id: true, code: true, name: true, unit: true } },
          location: { select: { id: true, code: true, name: true, type: true } },
          proposedBy: { select: { id: true, fullName: true, email: true } },
          approvedBy: { select: { id: true, fullName: true, email: true } },
          executedBy: { select: { id: true, fullName: true, email: true } },
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId: currentUser.id,
          action: 'EXECUTE_DISPOSAL',
          entity: 'DisposalRecord',
          entityId: record.id,
          oldValue: { status: 'APPROVED', onHand: onHandBefore },
          newValue: { status: 'COMPLETED', onHand: onHandAfter, disposedQuantity: input.actualQuantity },
        },
      });

      return completedRecord;
    });

    return result as any;
  }

  /**
   * Danh sách phiếu thanh lý có tìm kiếm, phân trang và bộ lọc
   */
  async getDisposals(
    query: QueryDisposalInput,
    _currentUser: AuthenticatedUser
  ): Promise<{ data: DisposalRecordResponse[]; pagination: PaginationMeta }> {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 100);
    const skip = (page - 1) * limit;

    const where: any = {};

    if (query.status) {
      where.status = query.status;
    }

    if (query.condition) {
      where.condition = query.condition;
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { recordNumber: { contains: term, mode: 'insensitive' } },
        { reason: { contains: term, mode: 'insensitive' } },
        { item: { name: { contains: term, mode: 'insensitive' } } },
        { item: { code: { contains: term, mode: 'insensitive' } } },
        { proposedBy: { fullName: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [total, data] = await Promise.all([
      prisma.disposalRecord.count({ where }),
      prisma.disposalRecord.findMany({
        where,
        include: {
          item: { select: { id: true, code: true, name: true, unit: true } },
          location: { select: { id: true, code: true, name: true, type: true } },
          proposedBy: { select: { id: true, fullName: true, email: true } },
          approvedBy: { select: { id: true, fullName: true, email: true } },
          executedBy: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;
    return {
      data: data as any,
      pagination: {
        page,
        limit,
        totalItems: total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }
}

export const disposalService = new DisposalService();
