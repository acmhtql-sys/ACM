import React, { useState, useEffect, useRef } from 'react';
import {
  ClipboardList,
  Plus,
  Check,
  ArrowRight,
  CornerDownLeft,
  Clock,
  XCircle,
  AlertTriangle,
  AlertCircle,
  Search,
  RefreshCw,
  ShieldAlert,
  Camera,
  CheckCircle,
  FileText,
  ChevronDown,
  ChevronUp,
  Package,
} from 'lucide-react';
import { isCameraReturnEnabled } from '../config/features';
import { CameraReturnModal } from '../components/camera/CameraReturnModal';
import { CameraBorrowModal } from '../components/camera/CameraBorrowModal';
import { CreateBorrowModal } from '../components/borrow/CreateBorrowModal';
import { BorrowJournalView } from '../components/borrow/BorrowJournalView';
import { StatusBadge } from '../components/StatusBadge';
import { apiClient } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useModalDismiss } from '../hooks/useModalDismiss';
import {
  clearPendingBorrowReturn,
  listPendingBorrowReturns,
  readPendingBorrowReturn,
  savePendingBorrowReturn,
  withBorrowReturnWebLock,
  listDurableBorrowReturnGuards,
  clearDurableBorrowReturnGuard,
  type DurableBorrowReturnGuard,
  type PendingBorrowReturn,
} from './borrowReturnPending';
import { inspectBorrowReturnStatusResponse } from './borrowReturnStatusClient';
import {
  buildReturnItems,
  createReturnIdempotencyKey,
  type ReturnCondition,
  type ReturnInputRow,
  type ReturnPayloadItem,
} from './borrowReturnPartial';

interface BorrowDetailItem {
  id: string;
  itemId: string;
  item?: { id: string; code: string; name: string; unit: string };
  quantity: number;
  returnedQuantity: number;
}

interface BorrowRecord {
  id: string;
  requestNumber: string;
  borrowerName?: string;
  borrowerEmail?: string;
  status: string;
  purpose: string;
  expectedBorrowDate: string;
  expectedReturnDate: string;
  actualBorrowDate?: string | null;
  actualReturnDate?: string | null;
  rejectionReason?: string | null;
  itemCount: number;
  notes?: string | null;
  details?: BorrowDetailItem[];
  isOverdue?: boolean;
}

const canManageBorrow = (role?: string) => role === 'ADMIN' || role === 'LAB_MANAGER';
const canReturnBorrow = (role?: string) =>
  role === 'ADMIN' || role === 'LAB_MANAGER' || role === 'TECHNICIAN';

export const BorrowReturnPage: React.FC = () => {
  const { user } = useAuth();
  const isOperator = canReturnBorrow(user?.role);
  const isManager = canManageBorrow(user?.role);

  const [borrows, setBorrows] = useState<BorrowRecord[]>([]);
  const [activeTab, setActiveTab] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  // Main view switcher: OPERATIONS vs JOURNAL
  const [mainView, setMainView] = useState<'OPERATIONS' | 'JOURNAL'>('OPERATIONS');
  // Handover Camera AI modal state
  const [cameraHandoverBorrow, setCameraHandoverBorrow] = useState<BorrowRecord | null>(null);

  // Create borrow modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  // Expanded borrow request row details state
  const [expandedBorrowId, setExpandedBorrowId] = useState<string | null>(null);

  // Return dialog state
  const [returningBorrow, setReturningBorrow] = useState<BorrowRecord | null>(null);
  const [returnRows, setReturnRows] = useState<Record<string, ReturnInputRow>>({});
  const [returnNotes, setReturnNotes] = useState<string>('');
  const [isCameraModalOpen, setIsCameraModalOpen] = useState<boolean>(false);
  const [capturedEvidencePhoto, setCapturedEvidencePhoto] = useState<string | null>(null);

  // Persisted return intents & reconciliation state
  const [pendingReturns, setPendingReturns] = useState<PendingBorrowReturn[]>([]);
  const [lostReturnGuards, setLostReturnGuards] = useState<DurableBorrowReturnGuard[]>([]);
  const [reconciliationStatus, setReconciliationStatus] = useState<
    Record<string, { status: 'checking' | 'completed' | 'unresolved'; message?: string }>
  >({});
  const [rejectedReturn, setRejectedReturn] = useState<{
    borrowId: string;
    key: string;
    message: string;
  } | null>(null);

  // Synchronous double-click guard
  const isSubmittingRef = useRef<boolean>(false);
  const activeUserRef = useRef<string | undefined>(user?.id);
  activeUserRef.current = user?.id;

  // Reject dialog state
  const [rejectingBorrowId, setRejectingBorrowId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');

  const rejectBackdropDismiss = useModalDismiss(
    Boolean(rejectingBorrowId),
    () => setRejectingBorrowId(null),
    Boolean(rejectingBorrowId && actionLoading === rejectingBorrowId)
  );

  const syncStorageIntents = () => {
    if (!user?.id) {
      setPendingReturns([]);
      setLostReturnGuards([]);
      return;
    }
    try {
      const pending = listPendingBorrowReturns(user.id);
      const guards = listDurableBorrowReturnGuards(user.id);
      setPendingReturns(pending);
      setLostReturnGuards(
        guards.filter(
          (g) => !pending.some((p) => p.borrowId === g.borrowId && p.key === g.key)
        )
      );
    } catch (err: any) {
      console.error('Lỗi khi đọc trạng thái giao dịch đã lưu:', err);
    }
  };

  useEffect(() => {
    syncStorageIntents();
  }, [user?.id]);

  const fetchBorrows = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/borrow-requests');
      if (res.data?.success) {
        setBorrows(res.data.data);
      }
    } catch (err: any) {
      console.error('Lỗi khi tải danh sách phiếu mượn:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBorrows();
  }, []);

  const handleApprove = async (id: string) => {
    if (!isManager) {
      setStatusMessage({
        type: 'error',
        text: 'Bạn không có quyền phê duyệt phiếu mượn (Yêu cầu vai trò ADMIN hoặc LAB_MANAGER)',
      });
      return;
    }
    setActionLoading(id);
    setStatusMessage(null);
    try {
      const res = await apiClient.patch(`/borrow-requests/${id}/approve`, {
        notes: 'Phê duyệt từ giao diện quản trị',
      });
      if (res.data?.success) {
        setStatusMessage({ type: 'success', text: `Đã phê duyệt thành công phiếu mượn!` });
        await fetchBorrows();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Có lỗi xảy ra khi phê duyệt';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setActionLoading(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectingBorrowId) return;
    if (!isManager) {
      setStatusMessage({
        type: 'error',
        text: 'Bạn không có quyền từ chối phiếu mượn (Yêu cầu vai trò ADMIN hoặc LAB_MANAGER)',
      });
      return;
    }
    if (!rejectReason.trim() || rejectReason.trim().length < 3) {
      setStatusMessage({ type: 'error', text: 'Lý do từ chối phải có ít nhất 3 ký tự' });
      return;
    }

    setActionLoading(rejectingBorrowId);
    setStatusMessage(null);
    try {
      const res = await apiClient.patch(`/borrow-requests/${rejectingBorrowId}/reject`, {
        rejectionReason: rejectReason.trim(),
      });
      if (res.data?.success) {
        setStatusMessage({ type: 'success', text: 'Đã từ chối phiếu mượn thành công' });
        setRejectingBorrowId(null);
        setRejectReason('');
        await fetchBorrows();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Có lỗi xảy ra khi từ chối';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setActionLoading(null);
    }
  };

  const handleHandover = async (id: string, photoUrl?: string) => {
    if (!isOperator) {
      setStatusMessage({
        type: 'error',
        text: 'Bạn không có quyền bàn giao kho (Yêu cầu vai trò ADMIN, LAB_MANAGER hoặc TECHNICIAN)',
      });
      return;
    }
    setActionLoading(id);
    setStatusMessage(null);
    try {
      const res = await apiClient.patch(`/borrow-requests/${id}/handover`, {
        notes: photoUrl ? 'Bàn giao linh kiện (Camera AI Verified)' : 'Bàn giao linh kiện tại quầy Lab',
        handoverPhotoUrl: photoUrl || undefined,
      });
      if (res.data?.success) {
        setStatusMessage({
          type: 'success',
          text: photoUrl
            ? 'Bàn giao kho thành công với ảnh minh chứng Camera AI! Linh kiện đã chuyển sang trạng thái đang mượn.'
            : 'Bàn giao kho thành công! Linh kiện đã chuyển sang trạng thái đang mượn.',
        });
        await fetchBorrows();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Có lỗi xảy ra khi bàn giao kho';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancel = async (id: string) => {
    if (
      !window.confirm(
        'Bạn có chắc chắn muốn hủy phiếu mượn này? Các giữ chỗ tồn kho sẽ được giải phóng.'
      )
    ) {
      return;
    }
    setActionLoading(id);
    setStatusMessage(null);
    try {
      const res = await apiClient.patch(`/borrow-requests/${id}/cancel`, {
        reason: 'Hủy theo yêu cầu người dùng',
      });
      if (res.data?.success) {
        setStatusMessage({
          type: 'success',
          text: 'Đã hủy phiếu mượn thành công và giải phóng tồn kho!',
        });
        await fetchBorrows();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Có lỗi xảy ra khi hủy phiếu mượn';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setActionLoading(null);
    }
  };

  const openReturnModal = (b: BorrowRecord) => {
    if (!isOperator) {
      setStatusMessage({
        type: 'error',
        text: 'Bạn không có quyền thực hiện hoàn trả linh kiện (Yêu cầu vai trò ADMIN, LAB_MANAGER hoặc TECHNICIAN)',
      });
      return;
    }
    setReturningBorrow(b);
    setIsCameraModalOpen(true);
    setReturnNotes('');
    setCapturedEvidencePhoto(null);
    setRejectedReturn(null);

    // Initialize rows: default to '0' to avoid accidental mass returns, letting operator specify exact quantities
    const rows: Record<string, ReturnInputRow> = {};
    b.details?.forEach((d) => {
      rows[d.id] = {
        quantity: '0',
        condition: 'GOOD',
      };
    });
    setReturnRows(rows);
  };

  const handleReturnConfirm = async (
    appliedRows?: Record<string, ReturnInputRow>,
    suggestedNotes?: string,
    evidencePhoto?: string
  ) => {
    if (!returningBorrow || !returningBorrow.details) return;
    if (!user?.id) {
      setStatusMessage({ type: 'error', text: 'Vui lòng đăng nhập để thực hiện hoàn trả' });
      return;
    }
    if (!isOperator) {
      setStatusMessage({
        type: 'error',
        text: 'Bạn không có quyền thực hiện hoàn trả linh kiện',
      });
      return;
    }

    // Synchronous click guard against rapid double clicks
    if (isSubmittingRef.current || actionLoading === returningBorrow.id) {
      return;
    }

    const effectiveRows = appliedRows || returnRows;
    const effectiveNotes = suggestedNotes !== undefined ? suggestedNotes : returnNotes;

    // Validate payload rows
    let items: ReturnPayloadItem[];
    try {
      items = buildReturnItems(returningBorrow.details, effectiveRows, effectiveNotes);
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Dữ liệu hoàn trả không hợp lệ',
      });
      return;
    }

    let key: string;
    try {
      key = createReturnIdempotencyKey();
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Không thể tạo khóa giao dịch an toàn',
      });
      return;
    }

    const photoUrl = evidencePhoto || capturedEvidencePhoto;
    const payload = {
      items,
      notes: effectiveNotes.trim() || 'Hoàn trả linh kiện tại phòng Lab',
      evidencePhotoUrl: photoUrl || undefined,
    };
    const record: PendingBorrowReturn = {
      version: 1,
      userId: user.id,
      borrowId: returningBorrow.id,
      key,
      payload,
      createdAt: Date.now(),
    };

    // Synchronous click guard set BEFORE the first await
    isSubmittingRef.current = true;
    setActionLoading(returningBorrow.id);
    setStatusMessage(null);

    // Pre-dispatch persist: check durable guard and save intent while holding exclusive Web Lock
    try {
      await withBorrowReturnWebLock(user.id, returningBorrow.id, () => {
        savePendingBorrowReturn(record);
      });
    } catch (err: any) {
      isSubmittingRef.current = false;
      setActionLoading(null);
      setStatusMessage({
        type: 'error',
        text: `Không thể lưu an toàn ý định hoàn trả (${err.message}). Đã dừng thao tác gửi API để bảo vệ kho.`,
      });
      return;
    }

    try {
      const res = await apiClient.post(
        `/borrow-requests/${returningBorrow.id}/return`,
        payload,
        {
          headers: {
            'Idempotency-Key': key,
          },
        }
      );

      const resData = res.data?.data;
      const receiptReturnNumber = resData?.returnNumber;
      const receiptBorrowId = resData?.borrowRequest?.id;

      const isReceiptValid =
        res.data?.success === true &&
        typeof receiptReturnNumber === 'string' &&
        receiptReturnNumber.trim().length > 0 &&
        receiptBorrowId === returningBorrow.id;

      if (isReceiptValid) {
        clearPendingBorrowReturn(user.id, returningBorrow.id, key);
        syncStorageIntents();
        setIsCameraModalOpen(false);
        setReturningBorrow(null);
        setReturnRows({});
        setReturnNotes('');
        setCapturedEvidencePhoto(null);
        setStatusMessage({
          type: 'success',
          text: `Đã hoàn trả thành công! Mã phiếu trả: ${receiptReturnNumber}`,
        });
        await fetchBorrows();
      } else {
        syncStorageIntents();
        setStatusMessage({
          type: 'error',
          text: 'Máy chủ trả về kết quả không xác định hoặc biên nhận không hợp lệ. Khóa giao dịch đã được giữ lại để đối soát.',
        });
      }
    } catch (err: any) {
      const status = err.response?.status;
      const data = err.response?.data;

      if ((status === 400 || status === 422 || status === 409) && data?.success === false) {
        // Structured definitive API rejection before state change
        const rejectionMsg = data.message || 'Yêu cầu bị từ chối';
        setRejectedReturn({
          borrowId: returningBorrow.id,
          key,
          message: `${rejectionMsg} (HTTP ${status})`,
        });
        setStatusMessage({
          type: 'error',
          text: `${rejectionMsg}. Yêu cầu được giữ lại cho đến khi bạn xác minh và gỡ chặn.`,
        });
      } else {
        // Lost response, timeout, network error, or 5xx: keep guard and pending record intact
        syncStorageIntents();
        const serverDetail = data?.message ? ` (${data.message})` : status ? ` (HTTP ${status})` : '';
        setStatusMessage({
          type: 'error',
          text: `Mất kết nối hoặc phản hồi không rõ ràng từ máy chủ${serverDetail}. Khóa Idempotency đã được lưu để bảo vệ số dư kho. Vui lòng đối soát trước khi thao tác tiếp.`,
        });
      }
    } finally {
      isSubmittingRef.current = false;
      setActionLoading(null);
    }
  };

  const handleReconcile = async (borrowId: string, key: string) => {
    if (!user?.id) return;
    setActionLoading(borrowId);
    setReconciliationStatus((prev) => ({
      ...prev,
      [borrowId]: { status: 'checking', message: 'Đang kiểm tra đối soát với máy chủ...' },
    }));

    try {
      const res = await apiClient.get(`/borrow-requests/${borrowId}/return-status/${key}`);
      const decision = inspectBorrowReturnStatusResponse(res.data, borrowId);

      if (decision.kind === 'COMPLETED') {
        try {
          clearPendingBorrowReturn(user.id, borrowId, key);
        } catch {
          clearDurableBorrowReturnGuard(user.id, borrowId, key);
        }
        syncStorageIntents();
        setReconciliationStatus((prev) => ({
          ...prev,
          [borrowId]: {
            status: 'completed',
            message: `Giao dịch đã hoàn tất trên máy chủ. Mã phiếu trả: ${decision.returnNumber}`,
          },
        }));
        setStatusMessage({
          type: 'success',
          text: `Đối soát thành công: Giao dịch hoàn trả đã được ghi nhận trước đó (Mã phiếu trả: ${decision.returnNumber})`,
        });
        if (returningBorrow?.id === borrowId) {
          setReturningBorrow(null);
        }
        await fetchBorrows();
      } else {
        setReconciliationStatus((prev) => ({
          ...prev,
          [borrowId]: { status: 'unresolved', message: decision.message },
        }));
        setStatusMessage({
          type: 'warning',
          text: `Kết quả đối soát: ${decision.message}`,
        });
      }
    } catch (err: any) {
      const msg =
        err.response?.data?.message || err.message || 'Không thể kết nối đến máy chủ để đối soát';
      setReconciliationStatus((prev) => ({
        ...prev,
        [borrowId]: { status: 'unresolved', message: `Lỗi kết nối khi đối soát: ${msg}` },
      }));
      setStatusMessage({
        type: 'error',
        text: `Không thể hoàn tất đối soát: ${msg}`,
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleClearRejected = (borrowId: string, key: string) => {
    if (!user?.id) return;
    try {
      clearPendingBorrowReturn(user.id, borrowId, key);
      syncStorageIntents();
      setRejectedReturn(null);
      setStatusMessage({
        type: 'success',
        text: 'Đã gỡ bỏ yêu cầu bị từ chối. Bạn có thể kiểm tra lại thông tin và nhập lại số lượng.',
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: `Không thể gỡ bỏ yêu cầu: ${err.message}`,
      });
    }
  };

  const handleDismissGuard = (borrowId: string, key: string) => {
    if (!user?.id) return;
    try {
      try {
        clearPendingBorrowReturn(user.id, borrowId, key);
      } catch {}
      try {
        clearDurableBorrowReturnGuard(user.id, borrowId, key);
      } catch {}
      syncStorageIntents();
      setStatusMessage({
        type: 'success',
        text: 'Đã gỡ bỏ chốt chặn đối soát. Bạn có thể bấm "Nhận hoàn trả" để thao tác lại.',
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: `Không thể gỡ bỏ chốt chặn: ${err.message}`,
      });
    }
  };

  const overdueCount = borrows.filter((b) => b.isOverdue).length;

  const filtered = borrows.filter((b) => {
    // Tab filter
    if (activeTab === 'OVERDUE') {
      if (!b.isOverdue) return false;
    } else if (activeTab !== 'ALL') {
      if (b.status !== activeTab) return false;
    }

    // Search filter
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchNumber = b.requestNumber?.toLowerCase().includes(term);
      const matchBorrower = b.borrowerName?.toLowerCase().includes(term);
      const matchPurpose = b.purpose?.toLowerCase().includes(term);
      if (!matchNumber && !matchBorrower && !matchPurpose) return false;
    }

    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between space-y-4 sm:flex-row sm:items-center sm:space-y-0">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-2xl break-words">
            Quản lý Mượn & Trả (Borrow & Return)
          </h1>
          <p className="mt-1 text-xs text-slate-500 font-medium break-words">
            Quy trình đăng ký, duyệt giữ chỗ (Reserved), bàn giao kho và xác nhận hoàn trả linh kiện an toàn
          </p>
        </div>
        <div className="flex items-center space-x-2.5">
          <button
            onClick={fetchBorrows}
            disabled={loading}
            className="inline-flex items-center space-x-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-card hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          {/* Issue #93: Nút tạo phiếu mượn có bảo vệ Staging Read-only */}
          <div className="inline-block relative group">
            <button
              type="button"
              disabled={import.meta.env.VITE_STAGING_READ_ONLY === 'true'}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition-all ${
                import.meta.env.VITE_STAGING_READ_ONLY === 'true'
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed border border-slate-300'
                  : 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm shadow-blue-500/20'
              }`}
              onClick={() => {
                if (import.meta.env.VITE_STAGING_READ_ONLY === 'true') return;
                setIsCreateModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              <span>Tạo phiếu mượn mới</span>
              {import.meta.env.VITE_STAGING_READ_ONLY === 'true' && (
                <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-normal">
                  Chỉ đọc
                </span>
              )}
            </button>
            {import.meta.env.VITE_STAGING_READ_ONLY === 'true' && (
              <div className="absolute left-0 top-full mt-1.5 hidden group-hover:block w-72 p-2 bg-slate-800 text-white text-xs rounded-xl shadow-lg z-50">
                Chức năng tạm khóa trên Cloud Staging để bảo vệ tồn kho (STAGING_READ_ONLY=true).
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Role Notice */}
      {!isOperator && (
        <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-800 flex items-start space-x-3 shadow-card">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <span>
            Bạn đang đăng nhập với vai trò <strong>{user?.role || 'Chưa đăng nhập'}</strong> (Chế độ xem chỉ đọc). Thao tác phê duyệt, bàn giao kho và nhận hoàn trả yêu cầu vai trò Thủ kho (Lab Manager) hoặc Kỹ thuật viên (Technician).
          </span>
        </div>
      )}

      {/* Pending Reconciliation Global Banner */}
      {(pendingReturns.length > 0 || lostReturnGuards.length > 0) && (
        <div className="p-4 rounded-2xl bg-indigo-50/80 border border-indigo-200 text-xs text-indigo-900 space-y-2.5 shadow-card">
          <div className="flex items-center space-x-2 font-bold">
            <AlertCircle className="h-4 w-4 text-indigo-600 shrink-0" />
            <span>
              Phát hiện {pendingReturns.length + lostReturnGuards.length} giao dịch hoàn trả đang chờ đối soát kết quả với máy chủ:
            </span>
          </div>
          <div className="space-y-2 pl-6">
            {pendingReturns.map((p) => (
              <div key={p.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>
                  Phiếu <strong>{p.borrowId}</strong> (Khóa: <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-indigo-200">{p.key}</code>)
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => handleReconcile(p.borrowId, p.key)}
                    disabled={actionLoading === p.borrowId}
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors cursor-pointer"
                  >
                    {actionLoading === p.borrowId ? 'Đang đối soát...' : 'Kiểm tra đối soát'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissGuard(p.borrowId, p.key)}
                    disabled={actionLoading === p.borrowId}
                    className="rounded-xl bg-slate-200 text-slate-700 px-3 py-1.5 text-[11px] font-semibold hover:bg-rose-100 hover:text-rose-800 disabled:opacity-50 transition-colors cursor-pointer"
                    title="Gỡ bỏ chốt chặn nếu máy chủ chưa ghi sổ để bạn có thể thao tác hoàn trả lại"
                  >
                    Gỡ bỏ chốt chặn
                  </button>
                </div>
              </div>
            ))}
            {lostReturnGuards.map((g) => (
              <div key={g.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>
                  Dấu chặn phiên trước: Phiếu <strong>{g.borrowId}</strong> (Khóa: <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-indigo-200">{g.key}</code>)
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => handleReconcile(g.borrowId, g.key)}
                    disabled={actionLoading === g.borrowId}
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors cursor-pointer"
                  >
                    {actionLoading === g.borrowId ? 'Đang đối soát...' : 'Kiểm tra đối soát'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissGuard(g.borrowId, g.key)}
                    disabled={actionLoading === g.borrowId}
                    className="rounded-xl bg-slate-200 text-slate-700 px-3 py-1.5 text-[11px] font-semibold hover:bg-rose-100 hover:text-rose-800 disabled:opacity-50 transition-colors cursor-pointer"
                    title="Gỡ bỏ chốt chặn nếu máy chủ chưa ghi sổ để bạn có thể thao tác hoàn trả lại"
                  >
                    Gỡ bỏ chốt chặn
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status banner */}
      {statusMessage && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-semibold flex items-center justify-between shadow-card ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
              : statusMessage.type === 'warning'
              ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
              : 'bg-rose-50 text-rose-800 border border-rose-200/80'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            onClick={() => setStatusMessage(null)}
            className="ml-2 font-bold hover:opacity-75"
          >
            ✕
          </button>
        </div>
      )}

      {/* Top Main View Switcher: Operations vs Audit Journal */}
      <div className="flex items-center space-x-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setMainView('OPERATIONS')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition flex items-center space-x-2 cursor-pointer ${
            mainView === 'OPERATIONS'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          <span>Phiếu mượn đang xử lý</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] ${
              mainView === 'OPERATIONS' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {borrows.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMainView('JOURNAL')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition flex items-center space-x-2 cursor-pointer ${
            mainView === 'JOURNAL'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Nhật ký Mượn - Trả (Audit Journal & 6 KPIs)</span>
        </button>
      </div>

      {mainView === 'JOURNAL' ? (
        <BorrowJournalView />
      ) : (
        <>
          {/* Filter & Search Bar */}
      <div className="flex flex-col space-y-3 lg:flex-row lg:items-center lg:justify-between lg:space-y-0 gap-3">
        {/* Modern Segmented Pill Tabs */}
        <div className="flex flex-wrap gap-1 bg-slate-100/90 p-1 rounded-2xl border border-slate-200/80">
          {[
            { key: 'ALL', label: 'Tất cả' },
            { key: 'PENDING', label: 'Chờ duyệt (Pending)' },
            { key: 'APPROVED', label: 'Đã duyệt (Approved)' },
            { key: 'HANDED_OVER', label: 'Đang mượn (Handed Over)' },
            { key: 'PARTIALLY_RETURNED', label: 'Đã trả 1 phần' },
            { key: 'RETURNED', label: 'Đã hoàn trả (Returned)' },
            {
              key: 'OVERDUE',
              label: `Quá hạn (${overdueCount})`,
              alert: overdueCount > 0,
            },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center space-x-1.5 ${
                activeTab === t.key
                  ? 'bg-white text-blue-600 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              } ${t.alert ? 'text-rose-600 font-bold' : ''}`}
            >
              <span>{t.label}</span>
              {t.alert && (
                <span className="h-2 w-2 rounded-full bg-rose-500 inline-block animate-ping" />
              )}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo mã phiếu, người mượn..."
            className="w-full rounded-xl border border-slate-200/90 bg-white py-2 pl-10 pr-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15 shadow-card"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-card overflow-hidden">
        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3.5 px-4">Mã phiếu</th>
                <th className="py-3.5 px-4">Người mượn</th>
                <th className="py-3.5 px-4">Trạng thái</th>
                <th className="py-3.5 px-4">Mục đích mượn</th>
                <th className="py-3.5 px-4">Ngày hẹn mượn - trả</th>
                <th className="py-3.5 px-4 text-center">Số loại linh kiện</th>
                <th className="py-3.5 px-4 text-center">Thao tác xử lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                    Không tìm thấy phiếu mượn nào phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filtered.map((b) => {
                  const pendingForThis = pendingReturns.find((p) => p.borrowId === b.id);
                  const guardForThis = lostReturnGuards.find((g) => g.borrowId === b.id);
                  const activeKey = pendingForThis?.key || guardForThis?.key;
                  const totalRequestedQty = (b.details || []).reduce(
                    (sum, d) => sum + (Number(d.quantity) || 0),
                    0
                  );

                  return (
                    <React.Fragment key={b.id}>
                      <tr className="hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-mono font-semibold text-blue-600">
                        <button
                          type="button"
                          onClick={() => setExpandedBorrowId((prev) => (prev === b.id ? null : b.id))}
                          className="inline-flex items-center space-x-1.5 hover:text-blue-800 hover:underline cursor-pointer group text-left"
                          title="Bấm để xem danh sách linh kiện chi tiết trong phiếu mượn"
                        >
                          <span>{b.requestNumber}</span>
                          {expandedBorrowId === b.id ? (
                            <ChevronUp className="h-3.5 w-3.5 text-blue-500" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-500" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {b.borrowerName || 'Sinh viên'}
                        </div>
                        {b.borrowerEmail && (
                          <div className="text-[11px] text-slate-400">{b.borrowerEmail}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-1.5">
                          <StatusBadge status={b.status} variant="borrow" />
                          {b.isOverdue && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 border border-red-200">
                              Quá hạn
                            </span>
                          )}
                          {activeKey && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                              Chờ đối soát
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-xs truncate" title={b.purpose}>
                        {b.purpose}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        <span>{b.expectedBorrowDate}</span>
                        <span className="mx-1">&rarr;</span>
                        <span className={b.isOverdue ? 'text-red-600 font-semibold' : ''}>
                          {b.expectedReturnDate}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        <div className="font-semibold text-slate-800">{b.itemCount} loại</div>
                        {totalRequestedQty > 0 && (
                          <div className="text-[11px] font-medium text-blue-600">
                            {totalRequestedQty} món
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {/* If this borrow has an unresolved return guard, surface reconcile button */}
                        {activeKey ? (
                          <div className="inline-flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleReconcile(b.id, activeKey)}
                              disabled={actionLoading === b.id}
                              className="inline-flex items-center space-x-1 rounded bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${actionLoading === b.id ? 'animate-spin' : ''}`}
                              />
                              <span>Đối soát giao dịch</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDismissGuard(b.id, activeKey)}
                              disabled={actionLoading === b.id}
                              className="rounded bg-slate-100 text-slate-600 px-2 py-1 text-[11px] font-semibold hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 cursor-pointer"
                              title="Gỡ bỏ chốt chặn đối soát để nhận hoàn trả lại"
                            >
                              Gỡ chặn
                            </button>
                          </div>
                        ) : (
                          <>
                            {b.status === 'PENDING' && (
                              <div className="inline-flex items-center space-x-1.5">
                                <button
                                  onClick={() => handleApprove(b.id)}
                                  disabled={actionLoading === b.id || !isManager}
                                  className="inline-flex items-center space-x-1 rounded bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                                >
                                  <Check className="h-3 w-3" />
                                  <span>Phê duyệt</span>
                                </button>
                                <button
                                  onClick={() => {
                                    setRejectingBorrowId(b.id);
                                    setRejectReason('');
                                  }}
                                  disabled={actionLoading === b.id || !isManager}
                                  className="inline-flex items-center space-x-1 rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                >
                                  <XCircle className="h-3 w-3" />
                                  <span>Từ chối</span>
                                </button>
                              </div>
                            )}
                            {b.status === 'APPROVED' && (
                              <div className="inline-flex items-center space-x-1.5">
                                <button
                                  onClick={() => setCameraHandoverBorrow(b)}
                                  disabled={actionLoading === b.id || !isOperator}
                                  className="inline-flex items-center space-x-1 rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                                  title="Quét camera AI xác nhận linh kiện và chụp ảnh minh chứng"
                                >
                                  <Camera className="h-3 w-3 text-emerald-600" />
                                  <span>Quét AI</span>
                                </button>
                                <button
                                  onClick={() => handleHandover(b.id)}
                                  disabled={actionLoading === b.id || !isOperator}
                                  className="inline-flex items-center space-x-1 rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                                >
                                  <ArrowRight className="h-3 w-3" />
                                  <span>Giao ngay</span>
                                </button>
                                <button
                                  onClick={() => handleCancel(b.id)}
                                  disabled={actionLoading === b.id || !isManager}
                                  className="inline-flex items-center space-x-1 rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 disabled:opacity-50"
                                >
                                  <span>Hủy phiếu</span>
                                </button>
                              </div>
                            )}
                            {(b.status === 'HANDED_OVER' || b.status === 'PARTIALLY_RETURNED') && isOperator && (
                              <button
                                onClick={() => openReturnModal(b)}
                                disabled={actionLoading === b.id}
                                className="inline-flex items-center space-x-1 rounded bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CornerDownLeft className="h-3 w-3" />
                                <span>Nhận hoàn trả</span>
                              </button>
                            )}
                            {b.status === 'RETURNED' && (
                              <span className="text-[11px] text-slate-400 font-medium">
                                Đã tất toán
                              </span>
                            )}
                            {b.status === 'REJECTED' && (
                              <span className="text-[11px] text-rose-400 font-medium">
                                Đã từ chối
                              </span>
                            )}
                            {b.status === 'CANCELLED' && (
                              <span className="text-[11px] text-slate-400 font-medium">
                                Đã hủy
                              </span>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                    {expandedBorrowId === b.id && (
                      <tr className="bg-blue-50/40 border-b border-slate-200">
                        <td colSpan={7} className="p-3.5">
                          <div className="rounded-xl border border-blue-200 bg-white p-3.5 shadow-2xs space-y-2.5">
                            <div className="text-xs font-bold text-slate-800 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                              <span className="flex flex-wrap items-center gap-2 text-blue-700">
                                <Package className="h-4 w-4 shrink-0" />
                                <span>Chi tiết các linh kiện yêu cầu trong phiếu {b.requestNumber}</span>
                                {b.details && b.details.length > 0 && (
                                  <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 border border-blue-200">
                                    {b.details.length} loại · Tổng {totalRequestedQty} món
                                  </span>
                                )}
                              </span>
                              {b.purpose && (
                                <span className="text-[11px] font-normal text-slate-500">
                                  Mục đích: <span className="font-medium text-slate-700">{b.purpose}</span>
                                </span>
                              )}
                            </div>
                            {b.details && b.details.length > 0 ? (
                              <div className="overflow-x-auto rounded-lg border border-slate-100">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-100">
                                    <tr>
                                      <th className="py-2 px-3">Mã SKU</th>
                                      <th className="py-2 px-3">Tên linh kiện / Thiết bị</th>
                                      <th className="py-2 px-3 text-center">Số lượng yêu cầu</th>
                                      <th className="py-2 px-3 text-center">ĐVT</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {b.details.map((d) => (
                                      <tr key={d.id} className="text-slate-700 hover:bg-slate-50/50">
                                        <td className="py-2 px-3 font-mono font-semibold text-blue-600">
                                          {d.item?.code || d.itemId}
                                        </td>
                                        <td className="py-2 px-3 font-medium text-slate-800">
                                          {d.item?.name || 'Linh kiện'}
                                        </td>
                                        <td className="py-2 px-3 text-center font-bold text-slate-900">
                                          {d.quantity}
                                        </td>
                                        <td className="py-2 px-3 text-center text-slate-500">
                                          {d.item?.unit || 'cái'}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                  <tfoot className="bg-blue-50/70 border-t-2 border-blue-200 text-xs">
                                    <tr>
                                      <td colSpan={2} className="py-2.5 px-3 font-bold text-slate-800">
                                        Tổng cộng ({b.details.length} loại linh kiện)
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono text-sm font-extrabold text-blue-700">
                                        {totalRequestedQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-semibold text-blue-700">
                                        món
                                      </td>
                                    </tr>
                                  </tfoot>
                                </table>
                              </div>
                            ) : (
                              <p className="text-xs text-slate-400 italic py-1">Không có thông tin chi tiết linh kiện trong phiếu này.</p>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Touch-Friendly Card View */}
        <div className="block md:hidden divide-y divide-slate-100 p-3 space-y-3">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              Không tìm thấy phiếu mượn nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            filtered.map((b) => {
              const pendingForThis = pendingReturns.find((p) => p.borrowId === b.id);
              const guardForThis = lostReturnGuards.find((g) => g.borrowId === b.id);
              const activeKey = pendingForThis?.key || guardForThis?.key;
              const totalRequestedQty = (b.details || []).reduce(
                (sum, d) => sum + (Number(d.quantity) || 0),
                0
              );

              return (
                <div
                  key={b.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 transition-all ${
                    b.isOverdue
                      ? 'border-rose-300 bg-rose-50/20'
                      : 'border-slate-200/90 bg-white shadow-2xs'
                  }`}
                >
                  {/* Top: Voucher Code & Status */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      {b.requestNumber}
                    </span>

                    <div className="flex items-center space-x-1.5 flex-wrap">
                      <StatusBadge status={b.status} variant="borrow" />
                      {b.isOverdue && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                          Quá hạn
                        </span>
                      )}
                      {activeKey && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                          Chờ đối soát
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Borrower Info */}
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug">
                      {b.borrowerName || 'Sinh viên'}
                    </h3>
                    {b.borrowerEmail && (
                      <p className="text-xs text-slate-400">{b.borrowerEmail}</p>
                    )}
                    {b.purpose && (
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                        <span className="font-semibold text-slate-500">Mục đích:</span> {b.purpose}
                      </p>
                    )}
                  </div>

                  {/* Dates & Items */}
                  <div className="grid grid-cols-2 gap-2 bg-slate-50/80 rounded-lg p-2 text-xs border border-slate-100">
                    <div>
                      <span className="block text-[10px] text-slate-400 font-medium uppercase">Hạn trả</span>
                      <span className={`font-semibold text-xs ${b.isOverdue ? 'text-rose-600' : 'text-slate-700'}`}>
                        {b.expectedReturnDate}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 font-medium uppercase">Linh kiện</span>
                      <span className="font-semibold text-slate-800 text-xs">
                        {b.itemCount} loại
                        {totalRequestedQty > 0 ? ` (${totalRequestedQty} món)` : ' linh kiện'}
                      </span>
                    </div>
                  </div>

                  {/* Expandable Component List on Mobile */}
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => setExpandedBorrowId((prev) => (prev === b.id ? null : b.id))}
                      className="inline-flex items-center space-x-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                    >
                      <Package className="h-3.5 w-3.5" />
                      <span>{expandedBorrowId === b.id ? 'Ẩn bớt linh kiện' : `Xem chi tiết ${b.itemCount} loại linh kiện`}</span>
                      {expandedBorrowId === b.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                    {expandedBorrowId === b.id && (
                      <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 space-y-1.5">
                        {b.details && b.details.length > 0 ? (
                          <>
                            {b.details.map((d) => (
                              <div key={d.id} className="flex items-center justify-between text-xs bg-white p-2 rounded border border-slate-100">
                                <div>
                                  <span className="font-semibold text-slate-800">{d.item?.name || 'Linh kiện'}</span>
                                  <span className="block font-mono text-[10px] text-blue-600">{d.item?.code || d.itemId}</span>
                                </div>
                                <div className="text-right">
                                  <span className="font-bold text-slate-900">{d.quantity}</span>
                                  <span className="text-[11px] text-slate-400 ml-1">{d.item?.unit || 'món'}</span>
                                </div>
                              </div>
                            ))}
                            <div className="flex items-center justify-between text-xs bg-blue-50 p-2 rounded border border-blue-200 font-bold text-blue-800">
                              <span>Tổng cộng ({b.details.length} loại)</span>
                              <span className="font-mono">{totalRequestedQty} món</span>
                            </div>
                          </>
                        ) : (
                          <p className="text-[11px] text-slate-400 italic">Không có chi tiết linh kiện.</p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="pt-2 border-t border-slate-100/80">
                    {activeKey ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleReconcile(b.id, activeKey)}
                          disabled={actionLoading === b.id}
                          className="inline-flex items-center justify-center space-x-1 rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${actionLoading === b.id ? 'animate-spin' : ''}`} />
                          <span>Đối soát</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDismissGuard(b.id, activeKey)}
                          disabled={actionLoading === b.id}
                          className="rounded-xl bg-slate-100 text-slate-700 py-2 text-xs font-semibold hover:bg-rose-50 hover:text-rose-700"
                        >
                          Gỡ chặn
                        </button>
                      </div>
                    ) : (
                      <>
                        {b.status === 'PENDING' && (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              onClick={() => handleApprove(b.id)}
                              disabled={actionLoading === b.id || !isManager}
                              className="inline-flex items-center justify-center space-x-1 rounded-xl bg-blue-600 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Phê duyệt</span>
                            </button>
                            <button
                              onClick={() => {
                                setRejectingBorrowId(b.id);
                                setRejectReason('');
                              }}
                              disabled={actionLoading === b.id || !isManager}
                              className="inline-flex items-center justify-center space-x-1 rounded-xl bg-rose-50 border border-rose-200 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Từ chối</span>
                            </button>
                          </div>
                        )}

                        {b.status === 'APPROVED' && (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              onClick={() => setCameraHandoverBorrow(b)}
                              disabled={actionLoading === b.id || !isOperator}
                              className="inline-flex items-center justify-center space-x-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                            >
                              <Camera className="h-3.5 w-3.5" />
                              <span>Quét AI giao</span>
                            </button>
                            <button
                              onClick={() => handleHandover(b.id)}
                              disabled={actionLoading === b.id || !isOperator}
                              className="inline-flex items-center justify-center space-x-1 rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                              <span>Giao ngay</span>
                            </button>
                          </div>
                        )}

                        {(b.status === 'HANDED_OVER' || b.status === 'PARTIALLY_RETURNED') && isOperator && (
                          <button
                            onClick={() => openReturnModal(b)}
                            disabled={actionLoading === b.id}
                            className="w-full inline-flex items-center justify-center space-x-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 transition"
                          >
                            <CornerDownLeft className="h-4 w-4" />
                            <span>Nhận hoàn trả (Quét Camera AI / Kiểm đếm)</span>
                          </button>
                        )}

                        {b.status === 'RETURNED' && (
                          <span className="block text-center text-xs text-slate-400 font-medium py-1">
                            Đã hoàn tất thanh toán & đối soát
                          </span>
                        )}

                        {b.status === 'REJECTED' && (
                          <span className="block text-center text-xs text-rose-500 font-medium py-1">
                            Đã từ chối mượn
                          </span>
                        )}

                        {b.status === 'CANCELLED' && (
                          <span className="block text-center text-xs text-slate-400 font-medium py-1">
                            Đã hủy phiếu
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      </>
      )}

      {/* Camera AI Handover Modal */}
      {cameraHandoverBorrow && (
        <CameraBorrowModal
          isOpen={Boolean(cameraHandoverBorrow)}
          onClose={() => setCameraHandoverBorrow(null)}
          catalogItems={(cameraHandoverBorrow.details || []).map((d) => ({
            id: d.itemId,
            code: d.item?.code || 'ITEM',
            name: d.item?.name || 'Linh kiện',
            unit: d.item?.unit || 'cái',
            totalAvailable: d.quantity,
          }))}
          onApplyBorrowItems={async (_items, liveProof) => {
            const borrowId = cameraHandoverBorrow.id;
            setCameraHandoverBorrow(null);
            await handleHandover(borrowId, liveProof?.dataUrl);
          }}
        />
      )}

      {/* AI Camera Return Modal - Direct and Primary Return Interface */}
      {isCameraModalOpen && returningBorrow && (
        <CameraReturnModal
          isOpen={isCameraModalOpen}
          onClose={() => {
            setIsCameraModalOpen(false);
            setReturningBorrow(null);
            setCapturedEvidencePhoto(null);
          }}
          borrowRecord={returningBorrow}
          autoPopulateBorrowItems={true}
          initialItems={returnRows}
          actionLoading={actionLoading === returningBorrow.id}
          submitError={statusMessage?.type === 'error' ? statusMessage.text : null}
          onClearSubmitError={() => setStatusMessage(null)}
          rejectedReturn={
            rejectedReturn && rejectedReturn.borrowId === returningBorrow.id
              ? rejectedReturn
              : null
          }
          onClearRejected={handleClearRejected}
          onApplyReturnRows={async (appliedRows, suggestedNotes, evidencePhoto) => {
            if (evidencePhoto) {
              setCapturedEvidencePhoto(evidencePhoto);
            }
            await handleReturnConfirm(appliedRows, suggestedNotes, evidencePhoto);
          }}
        />
      )}

      {/* Reject Modal Dialog */}
      {rejectingBorrowId && (
        <div
          {...rejectBackdropDismiss}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl border border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2 text-rose-600">
              <AlertTriangle className="h-4 w-4" />
              <span>Từ chối yêu cầu mượn linh kiện</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Vui lòng cung cấp lý do từ chối rõ ràng để gửi phản hồi cho người mượn:
            </p>

            <div className="mt-3">
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="VD: Không đủ số lượng khả dụng tại Lab, hoặc đề tài chưa được phê duyệt..."
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="mt-4 flex justify-end space-x-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setRejectingBorrowId(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleRejectConfirm}
                disabled={actionLoading === rejectingBorrowId}
                className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {actionLoading === rejectingBorrowId ? 'Đang xử lý...' : 'Xác nhận từ chối'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Create Borrow Request Modal */}
      <CreateBorrowModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => {
          setIsCreateModalOpen(false);
          fetchBorrows();
          setStatusMessage({
            type: 'success',
            text: 'Tạo phiếu mượn mới thành công! Phiếu đang ở trạng thái Chờ duyệt (Pending).',
          });
        }}
      />
    </div>
  );
};
