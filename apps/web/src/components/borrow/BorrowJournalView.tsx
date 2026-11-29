import React, { useState, useEffect, useCallback } from 'react';
import {
  ClipboardList,
  Search,
  Filter,
  Calendar,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Eye,
  Camera,
  RefreshCw,
  User,
  Package,
  Layers,
  ArrowRight,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  X,
  FileText,
} from 'lucide-react';
import { apiClient } from '../../services/api';
import {
  BorrowJournalResponse,
  BorrowJournalSummary,
  BorrowJournalItem,
} from '@acm/shared';

export const BorrowJournalView: React.FC = () => {
  const [data, setData] = useState<BorrowJournalResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [onlyViolations, setOnlyViolations] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);

  // Selected row for detail drawer / modal
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  // Image lightbox state
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  const fetchJournal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, any> = {
        page,
        limit: 15,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      if (onlyViolations) params.hasViolation = true;

      const res = await apiClient.get('/reports/borrow-journal', { params });
      if (res.data?.success) {
        setData(res.data.data);
      } else {
        setError(res.data?.message || 'Không thể tải nhật ký mượn - trả');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Lỗi kết nối khi tải nhật ký mượn - trả');
    } finally {
      setLoading(false);
    }
  }, [page, searchTerm, statusFilter, startDate, endDate, onlyViolations]);

  useEffect(() => {
    fetchJournal();
  }, [fetchJournal]);

  const summary = data?.summary || {
    totalLoans: 0,
    missingIncidentsCount: 0,
    overdueCount: 0,
    totalUnitsBorrowed: 0,
    totalUnitsReturned: 0,
    totalUnitsMissing: 0,
  };

  const getStatusBadge = (status: string, isOverdue: boolean, hasMissing: boolean) => {
    if (status === 'RETURNED') {
      return (
        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          <span>Đã trả đầy đủ</span>
        </span>
      );
    }
    if (status === 'RETURNED_OVERDUE') {
      return (
        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          <Clock className="h-3.5 w-3.5 text-amber-600" />
          <span>Đã trả đủ (Trễ hạn)</span>
        </span>
      );
    }
    if (status === 'PARTIALLY_RETURNED_OVERDUE') {
      return (
        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-300">
          <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
          <span>Trả thiếu & trễ hạn</span>
        </span>
      );
    }
    if (status === 'PARTIALLY_RETURNED') {
      return (
        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200">
          <AlertCircle className="h-3.5 w-3.5 text-orange-600" />
          <span>Trả thiếu linh kiện</span>
        </span>
      );
    }
    if (status === 'OVERDUE') {
      return (
        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          <Clock className="h-3.5 w-3.5 text-rose-600" />
          <span>Đang mượn (Quá hạn)</span>
        </span>
      );
    }
    if (status === 'HANDED_OVER') {
      return (
        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          <Package className="h-3.5 w-3.5 text-blue-600" />
          <span>Đang mượn</span>
        </span>
      );
    }
    if (status === 'APPROVED') {
      return (
        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
          <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600" />
          <span>Đã duyệt (Chờ lấy)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
        <span>{status}</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. KHU VỰC THỐNG KÊ 6 CHỈ SỐ KPI TỔNG QUAN */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* KPI 1: Tổng số lượt mượn */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tổng lượt mượn
            </span>
            <div className="h-7 w-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <ClipboardList className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-slate-900">{summary.totalLoans}</span>
            <span className="text-xs font-medium text-slate-500">lượt</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Giao dịch đã phát sinh</p>
        </div>

        {/* KPI 2: Số lần thiếu linh kiện */}
        <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4 shadow-xs transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-orange-700">
              Lần thiếu LK
            </span>
            <div className="h-7 w-7 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center">
              <AlertCircle className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-orange-800">{summary.missingIncidentsCount}</span>
            <span className="text-xs font-medium text-orange-600">lượt</span>
          </div>
          <p className="mt-1 text-[11px] text-orange-600/80">Lần trả thiếu so với mượn</p>
        </div>

        {/* KPI 3: Số lần trả trễ hạn */}
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-xs transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              Lần trễ hạn
            </span>
            <div className="h-7 w-7 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-rose-800">{summary.overdueCount}</span>
            <span className="text-xs font-medium text-rose-600">lượt</span>
          </div>
          <p className="mt-1 text-[11px] text-rose-600/80">Giao dịch quá hạn quy định</p>
        </div>

        {/* KPI 4: Tổng số linh kiện đã mượn */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tổng LK đã mượn
            </span>
            <div className="h-7 w-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Package className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-indigo-900">{summary.totalUnitsBorrowed}</span>
            <span className="text-xs font-medium text-slate-500">món/cái</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Số lượng linh kiện xuất kho</p>
        </div>

        {/* KPI 5: Tổng số linh kiện đã trả */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tổng LK đã trả
            </span>
            <div className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-emerald-700">{summary.totalUnitsReturned}</span>
            <span className="text-xs font-medium text-slate-500">món/cái</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Đã nhập kho an toàn</p>
        </div>

        {/* KPI 6: Số linh kiện còn thiếu */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
              LK còn thiếu
            </span>
            <div className="h-7 w-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-amber-900">{summary.totalUnitsMissing}</span>
            <span className="text-xs font-medium text-amber-700">món/cái</span>
          </div>
          <p className="mt-1 text-[11px] text-amber-700/80">Chưa hoàn trả hoặc xử lý</p>
        </div>
      </div>

      {/* 2. THANH CÔNG CỤ TÌM KIẾM VÀ BỘ LỌC */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Ô tìm kiếm */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tên người mượn, mã phiếu (BR-...), tên hoặc mã linh kiện..."
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
            />
          </div>

          {/* Lọc trạng thái */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">-- Tất cả trạng thái --</option>
              <option value="HANDED_OVER">Đang mượn</option>
              <option value="RETURNED">Đã trả đầy đủ</option>
              <option value="PARTIALLY_RETURNED">Trả thiếu linh kiện</option>
              <option value="OVERDUE">Quá hạn</option>
              <option value="PARTIALLY_RETURNED_OVERDUE">Trả thiếu & trễ hạn</option>
              <option value="PENDING">Chờ xác nhận</option>
            </select>

            {/* Bộ lọc ngày */}
            <div className="flex items-center space-x-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span>Từ:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="bg-transparent focus:outline-none text-xs text-slate-700"
              />
              <span>Đến:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="bg-transparent focus:outline-none text-xs text-slate-700"
              />
            </div>

            {/* Nút lọc vi phạm nhanh */}
            <button
              type="button"
              onClick={() => {
                setOnlyViolations(!onlyViolations);
                setPage(1);
              }}
              className={`inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition border cursor-pointer ${
                onlyViolations
                  ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Chỉ xem vi phạm</span>
            </button>

            {/* Nút làm mới */}
            <button
              type="button"
              onClick={fetchJournal}
              disabled={loading}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              title="Làm mới dữ liệu"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* 3. BẢNG CHI TIẾT NHẬT KÝ GIAO DỊCH (DESKTOP) & THẺ (MOBILE) */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {loading && !data ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <RefreshCw className="h-6 w-6 animate-spin mx-auto text-blue-500" />
            <p className="text-xs">Đang tải dữ liệu nhật ký mượn - trả...</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-rose-600 space-y-2">
            <AlertCircle className="h-6 w-6 mx-auto text-rose-500" />
            <p className="text-xs font-semibold">{error}</p>
            <button
              onClick={fetchJournal}
              className="mt-2 px-3 py-1.5 text-xs bg-rose-50 text-rose-700 rounded-lg hover:bg-rose-100"
            >
              Thử lại
            </button>
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <FileText className="h-8 w-8 mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-600">Không tìm thấy giao dịch nào</p>
            <p className="text-xs text-slate-400">
              Hãy thử thay đổi điều kiện tìm kiếm hoặc khoảng thời gian lọc.
            </p>
          </div>
        ) : (
          <div>
            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600 border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 font-bold uppercase tracking-wider text-[11px] text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Mã phiếu</th>
                    <th className="py-3 px-4">Người mượn</th>
                    <th className="py-3 px-4">Thời gian</th>
                    <th className="py-3 px-4">Linh kiện mượn - trả</th>
                    <th className="py-3 px-4 text-center">Trạng thái</th>
                    <th className="py-3 px-4">Người xác nhận</th>
                    <th className="py-3 px-4 text-center">Minh chứng</th>
                    <th className="py-3 px-4 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((row) => {
                    const isExpanded = expandedRowId === row.id;
                    return (
                      <React.Fragment key={row.id}>
                        <tr
                          className={`hover:bg-slate-50/60 transition ${
                            row.hasMissing || row.isOverdue ? 'bg-amber-50/20' : ''
                          }`}
                        >
                          {/* Mã phiếu */}
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {row.requestNumber}
                          </td>

                          {/* Người mượn */}
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{row.borrower.fullName}</div>
                            <div className="text-[11px] text-slate-400">{row.borrower.email}</div>
                            {row.borrower.studentOrStaffId && (
                              <div className="text-[10px] text-slate-500 font-mono">
                                MSSV: {row.borrower.studentOrStaffId}
                              </div>
                            )}
                          </td>

                          {/* Thời gian */}
                          <td className="py-3 px-4 text-[11px]">
                            <div>
                              <span className="text-slate-400">Mượn: </span>
                              <span className="font-medium text-slate-700">
                                {row.borrowedAt ? new Date(row.borrowedAt).toLocaleDateString('vi-VN') : '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400">Hạn: </span>
                              <span
                                className={`font-medium ${
                                  row.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-700'
                                }`}
                              >
                                {row.expectedReturnDate
                                  ? new Date(row.expectedReturnDate).toLocaleDateString('vi-VN')
                                  : '—'}
                              </span>
                            </div>
                            {row.actualReturnDate && (
                              <div>
                                <span className="text-slate-400">Trả: </span>
                                <span className="font-medium text-emerald-700">
                                  {new Date(row.actualReturnDate).toLocaleDateString('vi-VN')}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Linh kiện mượn - trả */}
                          <td className="py-3 px-4">
                            <div className="space-y-1 max-w-xs">
                              <div className="flex items-center space-x-2 text-xs">
                                <span className="font-semibold text-slate-900">{row.items.length} loại</span>
                                <span className="text-slate-400">•</span>
                                <span className="text-slate-600">
                                  Mượn: <b>{row.totalBorrowed}</b>
                                </span>
                                <span className="text-slate-400">•</span>
                                <span className="text-emerald-700">
                                  Trả: <b>{row.totalReturned}</b>
                                </span>
                              </div>
                              {row.totalMissing > 0 && (
                                <div className="text-[11px] font-bold text-rose-600 flex items-center space-x-1">
                                  <AlertCircle className="h-3 w-3 inline" />
                                  <span>Còn thiếu: {row.totalMissing} món</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Trạng thái */}
                          <td className="py-3 px-4 text-center">
                            {getStatusBadge(row.status, row.isOverdue, row.hasMissing)}
                          </td>

                          {/* Người xác nhận */}
                          <td className="py-3 px-4 text-[11px] space-y-0.5">
                            <div>
                              <span className="text-slate-400">Giao: </span>
                              <span className="font-medium text-slate-700">
                                {row.approver?.fullName || 'Hệ thống'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400">Nhận: </span>
                              <span className="font-medium text-slate-700">
                                {row.receiver?.fullName || '—'}
                              </span>
                            </div>
                          </td>

                          {/* Minh chứng ảnh 2 chiều */}
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center space-x-1.5">
                              {/* Ảnh lúc mượn */}
                              {row.handoverPhotoUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      url: row.handoverPhotoUrl!,
                                      title: `Minh chứng lúc mượn - ${row.requestNumber}`,
                                    })
                                  }
                                  className="relative group rounded-md overflow-hidden border border-emerald-300 w-8 h-8 flex items-center justify-center bg-emerald-50 cursor-pointer shadow-xs hover:ring-2 hover:ring-emerald-400 transition"
                                  title="Xem ảnh minh chứng lúc mượn (Camera AI)"
                                >
                                  <img
                                    src={row.handoverPhotoUrl}
                                    alt="Handover proof"
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ) : (
                                <span
                                  className="w-8 h-8 rounded-md border border-dashed border-slate-200 flex items-center justify-center text-slate-300 text-[9px]"
                                  title="Không có ảnh lúc mượn"
                                >
                                  —
                                </span>
                              )}

                              {/* Ảnh lúc trả */}
                              {row.returnPhotoUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      url: row.returnPhotoUrl!,
                                      title: `Minh chứng lúc hoàn trả - ${row.requestNumber}`,
                                    })
                                  }
                                  className="relative group rounded-md overflow-hidden border border-blue-300 w-8 h-8 flex items-center justify-center bg-blue-50 cursor-pointer shadow-xs hover:ring-2 hover:ring-blue-400 transition"
                                  title="Xem ảnh minh chứng lúc hoàn trả (Camera AI)"
                                >
                                  <img
                                    src={row.returnPhotoUrl}
                                    alt="Return proof"
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ) : (
                                <span
                                  className="w-8 h-8 rounded-md border border-dashed border-slate-200 flex items-center justify-center text-slate-300 text-[9px]"
                                  title="Không có ảnh lúc trả"
                                >
                                  —
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Nút xem chi tiết dòng */}
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setExpandedRowId(isExpanded ? null : row.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                              title={isExpanded ? 'Thu gọn' : 'Xem danh sách linh kiện'}
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                          </td>
                        </tr>

                        {/* Hàng mở rộng danh sách linh kiện chi tiết */}
                        {isExpanded && (
                          <tr className="bg-slate-50/80 border-b border-slate-200">
                            <td colSpan={8} className="p-4">
                              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                                <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
                                  <span>Chi tiết từng linh kiện trong phiếu {row.requestNumber}</span>
                                  {row.notes && (
                                    <span className="text-[11px] font-normal text-slate-500 italic">
                                      Ghi chú: {row.notes}
                                    </span>
                                  )}
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs text-left">
                                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                                      <tr>
                                        <th className="py-1.5 px-3">Mã SKU</th>
                                        <th className="py-1.5 px-3">Tên linh kiện</th>
                                        <th className="py-1.5 px-3 text-center">Đã mượn</th>
                                        <th className="py-1.5 px-3 text-center">Đã trả</th>
                                        <th className="py-1.5 px-3 text-center">Còn thiếu</th>
                                        <th className="py-1.5 px-3 text-center">Tình trạng</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {row.items.map((it) => (
                                        <tr key={it.id} className="hover:bg-slate-50/50">
                                          <td className="py-1.5 px-3 font-mono font-bold text-slate-700">
                                            {it.itemCode}
                                          </td>
                                          <td className="py-1.5 px-3 font-medium text-slate-900">
                                            {it.itemName}
                                          </td>
                                          <td className="py-1.5 px-3 text-center font-mono font-semibold text-slate-800">
                                            {it.borrowedQuantity} {it.unit}
                                          </td>
                                          <td className="py-1.5 px-3 text-center font-mono font-semibold text-emerald-700">
                                            {it.returnedQuantity} {it.unit}
                                          </td>
                                          <td className="py-1.5 px-3 text-center font-mono font-bold">
                                            {it.missingQuantity > 0 ? (
                                              <span className="text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                                                -{it.missingQuantity} {it.unit}
                                              </span>
                                            ) : (
                                              <span className="text-emerald-600">0</span>
                                            )}
                                          </td>
                                          <td className="py-1.5 px-3 text-center">
                                            <span
                                              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                                it.condition === 'DAMAGED'
                                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                                  : it.condition === 'LOST'
                                                  ? 'bg-red-50 text-red-800 border border-red-300'
                                                  : 'bg-emerald-50 text-emerald-700'
                                              }`}
                                            >
                                              {it.condition === 'DAMAGED'
                                                ? 'Hư hỏng'
                                                : it.condition === 'LOST'
                                                ? 'Thất lạc'
                                                : 'Tốt'}
                                            </span>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="lg:hidden divide-y divide-slate-100">
              {data.items.map((row) => (
                <div key={row.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">{row.requestNumber}</span>
                    {getStatusBadge(row.status, row.isOverdue, row.hasMissing)}
                  </div>

                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-slate-900">{row.borrower.fullName}</div>
                    <div className="text-slate-500">{row.borrower.email}</div>
                    {row.borrower.studentOrStaffId && (
                      <div className="text-slate-400 font-mono">MSSV: {row.borrower.studentOrStaffId}</div>
                    )}
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Mượn:</span>
                      <span className="font-medium text-slate-800">
                        {row.borrowedAt ? new Date(row.borrowedAt).toLocaleDateString('vi-VN') : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Hạn trả:</span>
                      <span
                        className={`font-medium ${
                          row.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-800'
                        }`}
                      >
                        {row.expectedReturnDate
                          ? new Date(row.expectedReturnDate).toLocaleDateString('vi-VN')
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-slate-200">
                      <span className="text-slate-600 font-medium">Linh kiện ({row.items.length} loại):</span>
                      <span>
                        Mượn <b>{row.totalBorrowed}</b> / Đã trả <b>{row.totalReturned}</b>
                      </span>
                    </div>
                    {row.totalMissing > 0 && (
                      <div className="flex justify-between text-rose-600 font-bold">
                        <span>Còn thiếu:</span>
                        <span>{row.totalMissing} món</span>
                      </div>
                    )}
                  </div>

                  {/* Minh chứng ảnh trên mobile */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-500">Ảnh minh chứng:</span>
                    <div className="flex items-center space-x-2">
                      {row.handoverPhotoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: row.handoverPhotoUrl!,
                              title: `Minh chứng lúc mượn - ${row.requestNumber}`,
                            })
                          }
                          className="px-2 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md text-[11px] font-semibold"
                        >
                          Ảnh mượn
                        </button>
                      )}
                      {row.returnPhotoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: row.returnPhotoUrl!,
                              title: `Minh chứng lúc trả - ${row.requestNumber}`,
                            })
                          }
                          className="px-2 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md text-[11px] font-semibold"
                        >
                          Ảnh trả
                        </button>
                      )}
                      {!row.handoverPhotoUrl && !row.returnPhotoUrl && (
                        <span className="text-slate-400 text-[11px]">Không có</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Phân trang */}
            {data.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-4 py-3 text-xs text-slate-500">
                <div>
                  Trang <b>{data.pagination.page}</b> / <b>{data.pagination.totalPages}</b> (Tổng{' '}
                  <b>{data.pagination.totalItems}</b> giao dịch)
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={!data.pagination.hasPrevPage}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                  >
                    Trang trước
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={!data.pagination.hasNextPage}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                  >
                    Trang sau
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. MODAL PHÓNG TO HÌNH ẢNH MINH CHỨNG (LIGHTBOX) */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-2xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-slate-50">
              <span className="text-xs font-bold text-slate-800">{lightboxImage.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-black/5">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[75vh] max-w-full object-contain rounded-lg shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
