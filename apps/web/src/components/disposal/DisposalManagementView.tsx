import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Trash2,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  Package,
  Layers,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  FileText,
  X,
  Sliders,
  Check,
  ChevronDown,
  MapPin,
  Database,
  TrendingDown,
} from 'lucide-react';
import { apiClient } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import {
  DisposalRecordResponse,
  DisposalStatus,
  DisposalCondition,
  ItemResponse,
  LocationResponse,
  StockBalanceResponse,
} from '@acm/shared';

export const DisposalManagementView: React.FC = () => {
  const { user } = useAuth();
  const isAdminOrManager = user?.role === 'ADMIN' || user?.role === 'LAB_MANAGER';

  const [records, setRecords] = useState<DisposalRecordResponse[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filter & Search
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [conditionFilter, setConditionFilter] = useState<string>('ALL');

  // Master Data
  const [items, setItems] = useState<ItemResponse[]>([]);
  const [locations, setLocations] = useState<LocationResponse[]>([]);
  const [balances, setBalances] = useState<StockBalanceResponse[]>([]);

  // Modal States
  const [isProposeModalOpen, setIsProposeModalOpen] = useState<boolean>(false);
  const [reviewingRecord, setReviewingRecord] = useState<DisposalRecordResponse | null>(null);
  const [executingRecord, setExecutingRecord] = useState<DisposalRecordResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Form State: Propose
  const [proposeItemId, setProposeItemId] = useState<string>('');
  const [proposeLocationId, setProposeLocationId] = useState<string>('');
  const [proposeQuantity, setProposeQuantity] = useState<number>(1);
  const [proposeCondition, setProposeCondition] = useState<DisposalCondition>('DAMAGED');
  const [proposeReason, setProposeReason] = useState<string>('');
  const [proposeMethod, setProposeMethod] = useState<string>('');
  const [proposeEvidenceUrl, setProposeEvidenceUrl] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [itemDropdownOpen, setItemDropdownOpen] = useState<boolean>(false);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState<boolean>(false);
  const [itemSearch, setItemSearch] = useState<string>('');

  // Form State: Review (Step 2)
  const [reviewDecision, setReviewDecision] = useState<'APPROVE' | 'REJECT' | 'REQUEST_REINSPECTION'>('APPROVE');
  const [reviewNotes, setReviewNotes] = useState<string>('');

  // Form State: Execute (Step 3 & 4)
  const [executeActualQty, setExecuteActualQty] = useState<number>(1);
  const [executeMethod, setExecuteMethod] = useState<string>('Tiêu hủy');
  const [executeNotes, setExecuteNotes] = useState<string>('');

  // KPI Summary Statistics
  const kpiStats = useMemo(() => {
    const safeRecords = Array.isArray(records) ? records : [];
    const total = safeRecords.length;
    const proposed = safeRecords.filter((r) => r.status === 'PROPOSED').length;
    const approved = safeRecords.filter((r) => r.status === 'APPROVED').length;
    const completed = safeRecords.filter((r) => r.status === 'COMPLETED').length;
    const totalQty = safeRecords.reduce((sum, r) => sum + (r.quantity || 0), 0);
    return { total, proposed, approved, completed, totalQty };
  }, [records]);

  const fetchDisposals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, any> = {};
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (conditionFilter !== 'ALL') params.condition = conditionFilter;

      const res = await apiClient.get('/disposal', { params });
      if (res.data?.success) {
        const raw = res.data.data;
        const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
        setRecords(list);
      } else {
        setError(res.data?.message || 'Không thể tải danh sách thanh lý');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Lỗi khi tải dữ liệu thanh lý');
    } finally {
      setLoading(false);
    }
  }, [searchTerm, statusFilter, conditionFilter]);

  const fetchMasterData = async () => {
    try {
      const [itRes, locRes, balRes] = await Promise.allSettled([
        apiClient.get('/items', { params: { limit: 100 } }),
        apiClient.get('/locations', { params: { limit: 100 } }),
        apiClient.get('/inventory/balance', { params: { limit: 100 } }),
      ]);
      if (itRes.status === 'fulfilled' && itRes.value.data?.success) {
        const list = Array.isArray(itRes.value.data.data) ? itRes.value.data.data : [];
        setItems(list.filter((i: any) => i.isActive !== false));
      }
      if (locRes.status === 'fulfilled' && locRes.value.data?.success) {
        const list = Array.isArray(locRes.value.data.data) ? locRes.value.data.data : [];
        setLocations(list.filter((l: any) => l.isActive !== false));
      }
      if (balRes.status === 'fulfilled' && balRes.value.data?.success) {
        const list = Array.isArray(balRes.value.data.data) ? balRes.value.data.data : [];
        setBalances(list);
      }
    } catch (e) {
      console.error('Lỗi khi tải master data thanh lý:', e);
    }
  };

  useEffect(() => {
    fetchDisposals();
    fetchMasterData();
  }, [fetchDisposals]);

  // Selected item onHand lookup
  const selectedBalance = useMemo(() => {
    if (!proposeItemId || !proposeLocationId) return 0;
    const b = balances.find((sb) => sb.itemId === proposeItemId && sb.locationId === proposeLocationId);
    return b?.onHand || 0;
  }, [proposeItemId, proposeLocationId, balances]);

  const itemTotalOnHand = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of balances) {
      map[b.itemId] = (map[b.itemId] || 0) + (b.onHand || 0);
    }
    return map;
  }, [balances]);

  const filteredProposeItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const list = q
      ? items.filter(
          (it) =>
            it.name.toLowerCase().includes(q) ||
            it.code.toLowerCase().includes(q)
        )
      : items;
    return [...list].sort((a, b) => (itemTotalOnHand[b.id] || 0) - (itemTotalOnHand[a.id] || 0));
  }, [items, itemSearch, itemTotalOnHand]);

  const selectedItemObj = useMemo(
    () => items.find((it) => it.id === proposeItemId) || null,
    [items, proposeItemId]
  );

  const selectedLocationObj = useMemo(
    () => locations.find((loc) => loc.id === proposeLocationId) || null,
    [locations, proposeLocationId]
  );

  const handleSelectProposeItem = (itemId: string) => {
    setProposeItemId(itemId);
    setItemDropdownOpen(false);
    setItemSearch('');
    const bestBal = balances.find((b) => b.itemId === itemId && (b.onHand || 0) > 0);
    if (bestBal) {
      setProposeLocationId(bestBal.locationId);
    }
  };

  // Handle Step 1: Submit Proposal
  const handleProposeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!proposeItemId) {
      setFormError('Vui lòng chọn linh kiện cần xử lý');
      return;
    }
    if (!proposeLocationId) {
      setFormError('Vui lòng chọn vị trí lưu kho của linh kiện');
      return;
    }
    if (proposeQuantity <= 0 || proposeQuantity > selectedBalance) {
      setFormError(`Số lượng đề xuất phải > 0 và <= tồn thực tế (${selectedBalance})`);
      return;
    }
    if (!proposeReason.trim() || proposeReason.trim().length < 5) {
      setFormError('Lý do đề xuất bắt buộc và phải có ít nhất 5 ký tự');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiClient.post('/disposal/propose', {
        itemId: proposeItemId,
        locationId: proposeLocationId,
        quantity: proposeQuantity,
        condition: proposeCondition,
        reason: proposeReason.trim(),
        method: proposeMethod.trim() || null,
        evidenceUrl: proposeEvidenceUrl.trim() || null,
      });

      if (res.data?.success) {
        setStatusMessage({ type: 'success', text: 'Đã tạo đề xuất thanh lý thành công (Mã: ' + res.data.data.recordNumber + ')' });
        setIsProposeModalOpen(false);
        // Reset form
        setProposeItemId('');
        setProposeLocationId('');
        setProposeQuantity(1);
        setProposeReason('');
        setProposeMethod('');
        setProposeEvidenceUrl('');
        await fetchDisposals();
      }
    } catch (err: any) {
      setFormError(err.response?.data?.message || 'Có lỗi xảy ra khi tạo đề xuất thanh lý');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Step 2: Approve / Reject / Re-inspect
  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingRecord) return;

    setIsSubmitting(true);
    try {
      const res = await apiClient.patch(`/disposal/${reviewingRecord.id}/approve`, {
        decision: reviewDecision,
        notes: reviewNotes.trim() || null,
      });

      if (res.data?.success) {
        setStatusMessage({
          type: 'success',
          text: `Đã ${reviewDecision === 'APPROVE' ? 'phê duyệt' : reviewDecision === 'REJECT' ? 'từ chối' : 'yêu cầu kiểm tra lại'} phiếu ${reviewingRecord.recordNumber}`,
        });
        setReviewingRecord(null);
        setReviewNotes('');
        await fetchDisposals();
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.response?.data?.message || 'Lỗi khi xử lý phê duyệt' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Step 3 & 4: Execute Disposal
  const handleExecuteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!executingRecord) return;

    if (executeActualQty <= 0 || executeActualQty > executingRecord.quantity) {
      alert(`Số lượng thực tế phải > 0 và <= số lượng đã duyệt (${executingRecord.quantity})`);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiClient.post(`/disposal/${executingRecord.id}/execute`, {
        actualQuantity: executeActualQty,
        method: executeMethod.trim(),
        notes: executeNotes.trim() || null,
      });

      if (res.data?.success) {
        setStatusMessage({
          type: 'success',
          text: `Thanh lý thành công! Đã khấu trừ ${executeActualQty} sản phẩm khỏi tồn kho và ghi sổ lịch sử.`,
        });
        setExecutingRecord(null);
        setExecuteNotes('');
        await fetchDisposals();
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.response?.data?.message || 'Lỗi khi thực hiện thanh lý' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const getConditionLabel = (cond: DisposalCondition) => {
    switch (cond) {
      case 'DAMAGED':
        return <span className="text-rose-600 bg-rose-50 px-2 py-0.5 rounded font-medium">Bị hư hỏng</span>;
      case 'OBSOLETE':
        return <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded font-medium">Không còn nhu cầu</span>;
      case 'UNSERVICEABLE':
        return <span className="text-red-700 bg-red-50 px-2 py-0.5 rounded font-medium">Không thể sử dụng</span>;
      case 'AGING':
        return <span className="text-blue-700 bg-blue-50 px-2 py-0.5 rounded font-medium">Tồn kho lâu ngày</span>;
      case 'UNKNOWN':
      default:
        return <span className="text-slate-600 bg-slate-100 px-2 py-0.5 rounded font-medium">Cần đánh giá lại</span>;
    }
  };

  const getStatusBadge = (st: DisposalStatus) => {
    switch (st) {
      case 'PROPOSED':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="h-3.5 w-3.5 text-amber-600" />
            <span>Chờ phê duyệt</span>
          </span>
        );
      case 'APPROVED':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <Check className="h-3.5 w-3.5 text-blue-600" />
            <span>Đã duyệt (Chờ thanh lý)</span>
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>Đã thanh lý & ghi kho</span>
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="h-3.5 w-3.5 text-rose-600" />
            <span>Từ chối</span>
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
            <span>Đã hủy</span>
          </span>
        );
      default:
        return <span className="px-2 py-0.5 rounded text-xs bg-slate-100">{st}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Thông báo trạng thái */}
      {statusMessage && (
        <div
          className={`rounded-xl border p-4 text-xs font-semibold flex items-center justify-between ${
            statusMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button onClick={() => setStatusMessage(null)} className="text-slate-400 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header và Nút đề xuất thanh lý */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
            Quản lý Hàng tồn & Thanh lý (Inventory Disposal)
          </h2>
          <p className="text-xs text-slate-500">
            Quy trình 4 bước chuẩn: Đề xuất xử lý → Phê duyệt thẩm quyền → Thanh lý thực tế → Cập nhật số dư kho an toàn
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setItemDropdownOpen(false);
              setLocationDropdownOpen(false);
              setItemSearch('');
              setIsProposeModalOpen(true);
            }}
            className="inline-flex items-center space-x-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Đề xuất thanh lý mới</span>
          </button>
        </div>
      </div>

      {/* 4 Thẻ KPI Thống kê Thanh lý */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Tổng phiếu thanh lý</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Package className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-black text-slate-900">{kpiStats.total}</span>
            <span className="text-xs text-slate-500 font-medium">đợt ({kpiStats.totalQty} món)</span>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/30 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-800">Chờ duyệt thẩm quyền</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-black text-amber-900">{kpiStats.proposed}</span>
            <span className="text-xs text-amber-700 font-medium">phiếu chờ duyệt</span>
          </div>
        </div>

        <div className="rounded-2xl border border-blue-200/80 bg-blue-50/30 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-blue-800">Đã duyệt (Chờ hủy)</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <Check className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-black text-blue-900">{kpiStats.approved}</span>
            <span className="text-xs text-blue-700 font-medium">phiếu đã thông qua</span>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-800">Đã thanh lý & Ghi sổ</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-black text-emerald-900">{kpiStats.completed}</span>
            <span className="text-xs text-emerald-700 font-medium">đã trừ kho an toàn</span>
          </div>
        </div>
      </div>

      {/* Banner 4 Bước Quy trình chuẩn */}
      <div className="rounded-2xl border border-slate-200 bg-linear-to-r from-slate-50 via-white to-rose-50/30 p-4 shadow-2xs">
        <div className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2.5 flex items-center justify-between flex-wrap gap-2">
          <span className="flex items-center space-x-1.5 text-slate-800">
            <ShieldCheck className="h-4 w-4 text-rose-600" />
            <span>Quy trình 4 bước Thanh lý Hàng tồn & Linh kiện hỏng</span>
          </span>
          <span className="text-[11px] font-normal text-slate-500">
            Bảo đảm tuân thủ nguyên tắc kế toán kho & Giao dịch ACID
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
            <span className="font-bold text-rose-600 block text-[10px] mb-0.5">BƯỚC 1</span>
            <span className="font-semibold text-slate-800 block text-xs">1. Đề xuất thanh lý</span>
            <span className="text-[11px] text-slate-500">Phát hiện linh kiện hỏng, hết hạn, mất chức năng.</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
            <span className="font-bold text-amber-600 block text-[10px] mb-0.5">BƯỚC 2</span>
            <span className="font-semibold text-slate-800 block text-xs">2. Thẩm định & Phê duyệt</span>
            <span className="text-[11px] text-slate-500">Admin/Manager xác minh nguyên nhân và phương án.</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
            <span className="font-bold text-blue-600 block text-[10px] mb-0.5">BƯỚC 3</span>
            <span className="font-semibold text-slate-800 block text-xs">3. Tiêu hủy / Bán thanh lý</span>
            <span className="text-[11px] text-slate-500">Thực hiện xử lý vật lý theo đúng phương án đã duyệt.</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
            <span className="font-bold text-emerald-600 block text-[10px] mb-0.5">BƯỚC 4</span>
            <span className="font-semibold text-slate-800 block text-xs">4. Ghi sổ & Giảm tồn kho</span>
            <span className="text-[11px] text-slate-500">Database tự động khấu trừ OnHand và ghi Audit Log.</span>
          </div>
        </div>
      </div>

      {/* Thanh tìm kiếm và bộ lọc */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo mã phiếu (DSP-...), linh kiện, lý do, người đề xuất..."
            className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 focus:border-rose-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center space-x-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
          >
            <option value="ALL">-- Tất cả trạng thái --</option>
            <option value="PROPOSED">Chờ phê duyệt</option>
            <option value="APPROVED">Đã duyệt (Chờ thanh lý)</option>
            <option value="COMPLETED">Đã thanh lý & ghi kho</option>
            <option value="REJECTED">Bị từ chối</option>
          </select>

          <select
            value={conditionFilter}
            onChange={(e) => setConditionFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
          >
            <option value="ALL">-- Tất cả tình trạng --</option>
            <option value="DAMAGED">Bị hư hỏng</option>
            <option value="OBSOLETE">Không còn nhu cầu</option>
            <option value="UNSERVICEABLE">Không thể sử dụng</option>
            <option value="AGING">Tồn kho lâu ngày</option>
          </select>

          <button
            type="button"
            onClick={fetchDisposals}
            title="Làm mới từ máy chủ"
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Danh sách phiếu thanh lý */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {loading && records.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <RefreshCw className="h-6 w-6 animate-spin mx-auto text-rose-500" />
            <p className="mt-2 text-xs">Đang tải danh sách thanh lý từ cơ sở dữ liệu...</p>
          </div>
        ) : records.length === 0 ? (
          <div className="p-8 sm:p-12 text-center space-y-4 max-w-lg mx-auto">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 border border-rose-200/60 shadow-2xs">
              <Trash2 className="h-7 w-7" />
            </div>
            <div>
              <div className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 mb-2">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                <span>Cơ sở dữ liệu đám mây đã kết nối</span>
              </div>
              <h3 className="text-base font-bold text-slate-800">
                Chưa có phiếu thanh lý nào trong kỳ kiểm kê
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Hệ thống đã kết nối cơ sở dữ liệu thành công. Bảng dữ liệu thanh lý hiện tại chưa phát sinh giao dịch nào. Bạn có thể bấm nút bên dưới để tạo phiếu đề xuất thực tế.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setItemDropdownOpen(false);
                  setLocationDropdownOpen(false);
                  setItemSearch('');
                  setIsProposeModalOpen(true);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 transition cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Tạo phiếu đề xuất mới</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600 border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 font-bold uppercase tracking-wider text-[11px] text-slate-500">
                <tr>
                  <th className="py-3 px-4">Mã phiếu</th>
                  <th className="py-3 px-4">Linh kiện & Vị trí</th>
                  <th className="py-3 px-4 text-center">Số lượng</th>
                  <th className="py-3 px-4">Tình trạng</th>
                  <th className="py-3 px-4">Lý do & Phương án</th>
                  <th className="py-3 px-4 text-center">Trạng thái</th>
                  <th className="py-3 px-4">Tiến trình xác nhận</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{r.recordNumber}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        [{r.item?.code}] {r.item?.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Vị trí: [{r.location?.code}] {r.location?.name}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-slate-800 text-sm">
                      {r.quantity} {r.item?.unit}
                    </td>
                    <td className="py-3 px-4">{getConditionLabel(r.condition)}</td>
                    <td className="py-3 px-4 max-w-xs">
                      <div className="text-slate-800 line-clamp-2">{r.reason}</div>
                      {r.method && <div className="text-[11px] text-slate-500 font-medium">Phương án: {r.method}</div>}
                    </td>
                    <td className="py-3 px-4 text-center">{getStatusBadge(r.status)}</td>
                    <td className="py-3 px-4 text-[11px] space-y-0.5">
                      <div>
                        <span className="text-slate-400">Đề xuất: </span>
                        <span className="font-medium text-slate-700">{r.proposedBy?.fullName}</span>
                      </div>
                      {r.approvedBy && (
                        <div>
                          <span className="text-slate-400">Duyệt: </span>
                          <span className="font-medium text-blue-700">{r.approvedBy.fullName}</span>
                        </div>
                      )}
                      {r.executedBy && (
                        <div>
                          <span className="text-slate-400">Thực hiện: </span>
                          <span className="font-medium text-emerald-700">{r.executedBy.fullName}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {/* Bước 2: Nút Phê duyệt cho Admin/Manager khi status == PROPOSED */}
                      {r.status === 'PROPOSED' && isAdminOrManager && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingRecord(r);
                            setReviewDecision('APPROVE');
                            setReviewNotes('');
                          }}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition cursor-pointer"
                        >
                          Phê duyệt
                        </button>
                      )}

                      {/* Bước 3: Nút Thanh lý cho Admin/Manager khi status == APPROVED */}
                      {r.status === 'APPROVED' && isAdminOrManager && (
                        <button
                          type="button"
                          onClick={() => {
                            setExecutingRecord(r);
                            setExecuteActualQty(r.quantity);
                            setExecuteMethod(r.method || 'Tiêu hủy');
                            setExecuteNotes('');
                          }}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition cursor-pointer shadow-xs"
                        >
                          Thực hiện thanh lý
                        </button>
                      )}

                      {r.status === 'COMPLETED' && (
                        <span className="text-[11px] font-medium text-emerald-600">Đã xong</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL 1: BƯỚC 1 – TẠO ĐỀ XUẤT XỬ LÝ HÀNG TỒN */}
      {isProposeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 my-8 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-rose-50/50 px-6 py-4">
              <div className="flex items-center space-x-2">
                <Trash2 className="h-5 w-5 text-rose-600" />
                <h3 className="text-base font-bold text-slate-900">Bước 1: Đề xuất xử lý hàng tồn / hỏng</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsProposeModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleProposeSubmit} className="p-6 space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 font-semibold">
                  {formError}
                </div>
              )}

              {/* Chọn linh kiện - Custom searchable dropdown */}
              <div className="relative">
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Linh kiện cần xử lý <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setItemDropdownOpen((v) => !v);
                    setLocationDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition cursor-pointer ${
                    itemDropdownOpen
                      ? 'border-rose-500 ring-2 ring-rose-100 bg-white'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300'
                  }`}
                >
                  {selectedItemObj ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0 rounded-md bg-rose-50 border border-rose-200/70 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-700">
                        {selectedItemObj.code}
                      </span>
                      <span className="truncate font-semibold text-slate-800">
                        {selectedItemObj.name}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        ({selectedItemObj.unit})
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-400">-- Chọn linh kiện cần xử lý --</span>
                  )}
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                      itemDropdownOpen ? 'rotate-180 text-rose-500' : ''
                    }`}
                  />
                </button>

                {itemDropdownOpen && (
                  <div className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden z-30">
                    <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-3 py-2">
                      <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={itemSearch}
                        onChange={(e) => setItemSearch(e.target.value)}
                        placeholder="Tìm theo mã SKU hoặc tên linh kiện..."
                        className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
                        autoFocus
                      />
                      {itemSearch && (
                        <button
                          type="button"
                          onClick={() => setItemSearch('')}
                          className="text-slate-400 hover:text-slate-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                      {filteredProposeItems.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">
                          Không tìm thấy linh kiện phù hợp
                        </div>
                      ) : (
                        filteredProposeItems.map((it) => {
                          const totalStock = itemTotalOnHand[it.id] || 0;
                          const isSelected = it.id === proposeItemId;
                          return (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => handleSelectProposeItem(it.id)}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition cursor-pointer ${
                                isSelected
                                  ? 'bg-rose-50/80 text-rose-900'
                                  : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                  {it.code}
                                </span>
                                <span className="truncate font-medium">{it.name}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    totalStock > 0
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                                      : 'bg-slate-100 text-slate-400'
                                  }`}
                                >
                                  Tồn: {totalStock}
                                </span>
                                {isSelected && <Check className="h-3.5 w-3.5 text-rose-600" />}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Chọn vị trí lưu kho - Custom dropdown */}
              <div className="relative">
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Vị trí lưu kho <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setLocationDropdownOpen((v) => !v);
                    setItemDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition cursor-pointer ${
                    locationDropdownOpen
                      ? 'border-rose-500 ring-2 ring-rose-100 bg-white'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300'
                  }`}
                >
                  {selectedLocationObj ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                      <span className="shrink-0 rounded-md bg-blue-50 border border-blue-200/70 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-700">
                        {selectedLocationObj.type}
                      </span>
                      <span className="truncate font-semibold text-slate-800">
                        {selectedLocationObj.code} – {selectedLocationObj.name}
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-400">-- Chọn vị trí lưu kho --</span>
                  )}
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                      locationDropdownOpen ? 'rotate-180 text-rose-500' : ''
                    }`}
                  />
                </button>

                {locationDropdownOpen && (
                  <div className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden z-30">
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                      {locations.length === 0 ? (
                        <div className="py-5 text-center text-xs text-slate-400">
                          Chưa có vị trí kho nào
                        </div>
                      ) : (
                        locations.map((loc) => {
                          const locBal = proposeItemId
                            ? balances.find(
                                (b) => b.itemId === proposeItemId && b.locationId === loc.id
                              )?.onHand || 0
                            : null;
                          const isSelected = loc.id === proposeLocationId;
                          return (
                            <button
                              key={loc.id}
                              type="button"
                              onClick={() => {
                                setProposeLocationId(loc.id);
                                setLocationDropdownOpen(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition cursor-pointer ${
                                isSelected
                                  ? 'bg-rose-50/80 text-rose-900'
                                  : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700">
                                  {loc.type}
                                </span>
                                <span className="truncate font-medium">
                                  {loc.code} – {loc.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {locBal !== null && (
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      locBal > 0
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                                        : 'bg-slate-100 text-slate-400'
                                    }`}
                                  >
                                    Tồn: {locBal}
                                  </span>
                                )}
                                {isSelected && <Check className="h-3.5 w-3.5 text-rose-600" />}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {proposeItemId && proposeLocationId && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1 text-[11px] text-slate-600 font-medium">
                    <span>Tồn thực tế tại vị trí này:</span>
                    <b className={`font-mono ${selectedBalance > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {selectedBalance}
                    </b>
                    <span>{selectedItemObj?.unit || 'sản phẩm'}</span>
                  </p>
                )}
              </div>

              {/* Số lượng & Tình trạng */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Số lượng đề xuất <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={selectedBalance || 1}
                    value={proposeQuantity}
                    onChange={(e) => setProposeQuantity(parseInt(e.target.value, 10) || 1)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold focus:border-rose-500 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Phân loại tình trạng <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={proposeCondition}
                    onChange={(e) => setProposeCondition(e.target.value as DisposalCondition)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium focus:border-rose-500 focus:outline-none"
                  >
                    <option value="DAMAGED">Linh kiện bị hư hỏng</option>
                    <option value="OBSOLETE">Không còn nhu cầu sử dụng</option>
                    <option value="UNSERVICEABLE">Không thể sử dụng</option>
                    <option value="AGING">Tồn kho lâu ngày</option>
                    <option value="UNKNOWN">Cần đánh giá lại</option>
                  </select>
                </div>
              </div>

              {/* Lý do đề xuất */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Lý do đề xuất xử lý <span className="text-red-500">* (tối thiểu 5 ký tự)</span>
                </label>
                <textarea
                  value={proposeReason}
                  onChange={(e) => setProposeReason(e.target.value)}
                  placeholder="Ví dụ: Đã hỏng mạch sau giờ thực hành không thể sửa chữa / Hàng hết hạn dùng..."
                  rows={2}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                  required
                />
              </div>

              {/* Phương án đề xuất (Tùy chọn) */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phương án xử lý dự kiến</label>
                <input
                  type="text"
                  value={proposeMethod}
                  onChange={(e) => setProposeMethod(e.target.value)}
                  placeholder="Ví dụ: Tiêu hủy / Rã linh kiện phụ / Xuất bán phế liệu..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                />
              </div>

              {/* Minh chứng ảnh (URL) */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Đường dẫn ảnh minh chứng (nếu có)</label>
                <input
                  type="text"
                  value={proposeEvidenceUrl}
                  onChange={(e) => setProposeEvidenceUrl(e.target.value)}
                  placeholder="https://... hoặc data:image/..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono focus:border-rose-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsProposeModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50 transition"
                >
                  {isSubmitting ? 'Đang gửi...' : 'Gửi đề xuất'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: BƯỚC 2 – KIỂM TRA VÀ PHÊ DUYỆT (ADMIN / MANAGER) */}
      {reviewingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 my-8 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-blue-50/50 px-6 py-4">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">Bước 2: Phê duyệt đề xuất thanh lý</h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewingRecord(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleReviewSubmit} className="p-6 space-y-4 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl space-y-1">
                <div>
                  Mã phiếu: <b>{reviewingRecord.recordNumber}</b>
                </div>
                <div>
                  Linh kiện: <b>[{reviewingRecord.item?.code}] {reviewingRecord.item?.name}</b>
                </div>
                <div>
                  Số lượng đề xuất: <b>{reviewingRecord.quantity}</b> {reviewingRecord.item?.unit}
                </div>
                <div>
                  Người đề xuất: <b>{reviewingRecord.proposedBy?.fullName}</b>
                </div>
                <div>
                  Lý do: <i>{reviewingRecord.reason}</i>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Quyết định thẩm định:</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewDecision('APPROVE')}
                    className={`py-2 px-2 text-center rounded-xl border text-xs font-bold transition cursor-pointer ${
                      reviewDecision === 'APPROVE'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Phê duyệt
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewDecision('REQUEST_REINSPECTION')}
                    className={`py-2 px-2 text-center rounded-xl border text-xs font-bold transition cursor-pointer ${
                      reviewDecision === 'REQUEST_REINSPECTION'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Kiểm tra lại
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewDecision('REJECT')}
                    className={`py-2 px-2 text-center rounded-xl border text-xs font-bold transition cursor-pointer ${
                      reviewDecision === 'REJECT'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Từ chối
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú xác nhận thẩm quyền:</label>
                <textarea
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Ghi chú đánh giá, hướng dẫn kiểm tra bổ sung hoặc lý do từ chối..."
                  rows={3}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReviewingRecord(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50 transition cursor-pointer"
                >
                  {isSubmitting ? 'Đang lưu...' : 'Lưu kết quả duyệt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: BƯỚC 3 & 4 – THỰC HIỆN THANH LÝ & GHI SỔ TỒN KHO */}
      {executingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 my-8 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-rose-50/50 px-6 py-4">
              <div className="flex items-center space-x-2">
                <Trash2 className="h-5 w-5 text-rose-600" />
                <h3 className="text-base font-bold text-slate-900">Bước 3 & 4: Thực hiện thanh lý kho</h3>
              </div>
              <button
                type="button"
                onClick={() => setExecutingRecord(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleExecuteSubmit} className="p-6 space-y-4 text-xs">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 space-y-1">
                <p className="font-bold flex items-center space-x-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <span>Xác nhận khấu trừ tồn kho thực tế</span>
                </p>
                <p className="text-[11px] text-amber-800">
                  Sau khi xác nhận, hệ thống sẽ tự động trừ số lượng thực tế khỏi kho OnHand, ghi sổ StockMovement và lưu
                  lịch sử vĩnh viễn (không xóa linh kiện gốc).
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Số lượng thực tế thanh lý <span className="text-red-500">* (Tối đa {executingRecord.quantity})</span>
                </label>
                <input
                  type="number"
                  min="1"
                  max={executingRecord.quantity}
                  value={executeActualQty}
                  onChange={(e) => setExecuteActualQty(parseInt(e.target.value, 10) || 1)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold focus:border-rose-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Phương án thực hiện <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={executeMethod}
                  onChange={(e) => setExecuteMethod(e.target.value)}
                  placeholder="Ví dụ: Tiêu hủy an toàn / Tái chế / Bán thanh lý phế liệu..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Biên bản / Ghi chú thực hiện:</label>
                <textarea
                  value={executeNotes}
                  onChange={(e) => setExecuteNotes(e.target.value)}
                  placeholder="Ghi chú người chứng kiến, số biên bản hoặc chi tiết quá trình hủy..."
                  rows={3}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setExecutingRecord(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50 transition cursor-pointer shadow-sm"
                >
                  {isSubmitting ? 'Đang ghi sổ...' : 'Xác nhận hoàn tất thanh lý'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
