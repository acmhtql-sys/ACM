import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  Calendar,
  User,
  AlertCircle,
  Package,
  Layers,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Camera,
  ShieldCheck,
  Search,
  ChevronDown,
  Check,
} from 'lucide-react';
import { apiClient } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { useModalDismiss } from '../../hooks/useModalDismiss';
import { DatePickerVi } from '../common/DatePickerVi';
import { CameraBorrowModal } from '../camera/CameraBorrowModal';

export interface CreateBorrowModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

interface ItemOption {
  id: string;
  code: string;
  name: string;
  unit: string;
  totalAvailable: number;
  category?: { name: string };
  imageUrl?: string | null;
}

interface UserOption {
  id: string;
  fullName: string;
  email: string;
  role: string;
  studentOrStaffId?: string | null;
  department?: string | null;
}

interface BorrowItemRow {
  itemId: string;
  quantity: number;
}

function getLocalDateString(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDaysToIso(baseIso: string, days: number): string {
  if (!baseIso || !/^\d{4}-\d{2}-\d{2}$/.test(baseIso)) return '';
  const [y, m, d] = baseIso.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d + days);
  return getLocalDateString(dateObj);
}

function normalizeSearchText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

interface SearchableItemSelectProps {
  items: ItemOption[];
  value: string;
  selectedOtherIds: Set<string>;
  onChange: (itemId: string) => void;
}

const SearchableItemSelect: React.FC<SearchableItemSelectProps> = ({
  items,
  value,
  selectedOtherIds,
  onChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === value) || null,
    [items, value]
  );

  const filteredItems = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) return items;
    const tokens = q.split(/\s+/).filter(Boolean);
    return items.filter((it) => {
      const haystack = normalizeSearchText(
        `${it.code} ${it.name} ${it.category?.name || ''}`
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [items, searchQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (itemId: string) => {
    onChange(itemId);
    setSearchQuery('');
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-left text-sm shadow-sm transition-colors cursor-pointer ${
          isOpen
            ? 'border-blue-500 ring-2 ring-blue-500/20'
            : 'border-slate-300 hover:border-slate-400'
        }`}
      >
        {selectedItem ? (
          <span className="flex items-center gap-2 min-w-0 flex-1">
            <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 shrink-0">
              {selectedItem.code}
            </span>
            <span className="text-slate-800 font-medium truncate">
              {selectedItem.name}
            </span>
            <span className="text-xs text-emerald-600 font-semibold shrink-0 hidden sm:inline">
              (Khả dụng: {selectedItem.totalAvailable} {selectedItem.unit})
            </span>
          </span>
        ) : (
          <span className="text-slate-400 flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span>Tìm hoặc chọn linh kiện từ danh mục...</span>
          </span>
        )}
        <ChevronDown
          className={`h-4 w-4 text-slate-400 shrink-0 transition-transform ${
            isOpen ? 'rotate-180 text-blue-500' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 z-40 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          {/* Search input */}
          <div className="p-2 border-b border-slate-100 bg-slate-50/80">
            <div className="relative flex items-center">
              <Search className="h-4 w-4 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const firstAvailable = filteredItems.find((it) => it.totalAvailable > 0);
                    if (firstAvailable) {
                      handleSelect(firstAvailable.id);
                    }
                  }
                }}
                placeholder="Gõ tên linh kiện, mã SKU (VD: LED, SEN-US, Servo)..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-8 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    inputRef.current?.focus();
                  }}
                  className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Xóa từ khóa"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="mt-1 px-0.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>
                Hiển thị <strong className="text-slate-700">{filteredItems.length}</strong> / {items.length} linh kiện
              </span>
              {searchQuery && filteredItems.some((it) => it.totalAvailable > 0) && (
                <span className="text-blue-600 hidden sm:inline">Nhấn Enter để chọn nhanh</span>
              )}
            </div>
          </div>

          {/* Filtered items list */}
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {filteredItems.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-500">
                Không tìm thấy linh kiện phù hợp với &ldquo;<strong className="text-slate-700">{searchQuery}</strong>&rdquo;
              </div>
            ) : (
              filteredItems.map((it) => {
                const outOfStock = it.totalAvailable <= 0;
                const isSelected = it.id === value;
                const isPickedElsewhere = !isSelected && selectedOtherIds.has(it.id);

                return (
                  <button
                    key={it.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => handleSelect(it.id)}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                      outOfStock
                        ? 'opacity-50 bg-slate-50 cursor-not-allowed'
                        : isSelected
                        ? 'bg-blue-50 text-blue-900 cursor-pointer'
                        : 'hover:bg-blue-50/60 cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 shrink-0">
                          {it.code}
                        </span>
                        <span className="text-sm font-medium text-slate-800 truncate">
                          {it.name}
                        </span>
                        {isPickedElsewhere && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                            Đã có trong phiếu
                          </span>
                        )}
                      </div>
                      {it.category?.name && (
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                          {it.category.name}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {outOfStock ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                          HẾT HÀNG
                        </span>
                      ) : (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Khả dụng: {it.totalAvailable} {it.unit}
                        </span>
                      )}
                      {isSelected && <Check className="h-4 w-4 text-blue-600 shrink-0" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const CreateBorrowModal: React.FC<CreateBorrowModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { user } = useAuth();
  const isPrivileged = user?.role === 'ADMIN' || user?.role === 'LAB_MANAGER' || user?.role === 'TECHNICIAN';

  const COMMON_PURPOSES = [
    'Thực hành môn học',
    'Nghiên cứu / Đồ án',
    'Thi đấu Robotics & AI',
    'Hoạt động CLB Robotics',
  ];
  const purposeInputRef = useRef<HTMLInputElement>(null);

  // Form states
  const [borrowerId, setBorrowerId] = useState<string>('');
  const [purpose, setPurpose] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Default dates: borrow today, return 7 days later
  const todayStr = useMemo(() => getLocalDateString(), []);
  const defaultReturnStr = useMemo(() => addDaysToIso(getLocalDateString(), 7), []);

  const [expectedBorrowDate, setExpectedBorrowDate] = useState<string>(todayStr);
  const [expectedReturnDate, setExpectedReturnDate] = useState<string>(defaultReturnStr);

  const handleBorrowDateChange = (newBorrowDate: string) => {
    setExpectedBorrowDate(newBorrowDate);
    if (!expectedReturnDate || expectedReturnDate < newBorrowDate) {
      setExpectedReturnDate(newBorrowDate ? addDaysToIso(newBorrowDate, 7) : '');
    }
  };

  const handleApplyPreset = (days: number) => {
    const base = expectedBorrowDate || todayStr;
    setExpectedReturnDate(addDaysToIso(base, days));
  };

  const borrowDurationDays = useMemo(() => {
    if (!expectedBorrowDate || !expectedReturnDate) return null;
    const b = new Date(expectedBorrowDate).getTime();
    const r = new Date(expectedReturnDate).getTime();
    if (isNaN(b) || isNaN(r)) return null;
    return Math.round((r - b) / (1000 * 60 * 60 * 24));
  }, [expectedBorrowDate, expectedReturnDate]);

  // Selected items list
  const [itemsList, setItemsList] = useState<BorrowItemRow[]>([
    { itemId: '', quantity: 1 },
  ]);

  // Catalog & user data
  const [catalogItems, setCatalogItems] = useState<ItemOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [editingRowIndex, setEditingRowIndex] = useState<number | null>(null);

  // Camera AI Scanning & Live Proof state
  const [isCameraModalOpen, setIsCameraModalOpen] = useState<boolean>(false);
  const [liveProofPhoto, setLiveProofPhoto] = useState<{
    dataUrl: string;
    timestamp: string;
  } | null>(null);

  const handleApplyCameraItems = useCallback(
    (
      scannedItems: Array<{ itemId: string; quantity: number }>,
      liveProof?: { dataUrl: string; timestamp: string }
    ) => {
      setItemsList((prev) => {
        const currentValid = prev.filter((r) => r.itemId);
        const map = new Map<string, number>();
        for (const row of currentValid) {
          map.set(row.itemId, row.quantity);
        }
        for (const scan of scannedItems) {
          map.set(scan.itemId, Math.max(map.get(scan.itemId) || 0, scan.quantity));
        }
        return Array.from(map.entries()).map(([itemId, quantity]) => ({
          itemId,
          quantity,
        }));
      });

      if (liveProof) {
        setLiveProofPhoto(liveProof);
        setNotes((prev) => {
          const stamp = `[Ảnh chụp bàn giao lúc ${liveProof.timestamp} - Live Camera Verified]`;
          return prev ? `${prev}\n${stamp}` : stamp;
        });
      }
    },
    []
  );

  // Load active catalog items and users on open
  useEffect(() => {
    if (!isOpen) return;

    setErrorMessage(null);
    setPurpose('');
    setNotes('');
    setLiveProofPhoto(null);
    setIsCameraModalOpen(false);
    setExpectedBorrowDate(todayStr);
    setExpectedReturnDate(defaultReturnStr);
    setItemsList([{ itemId: '', quantity: 1 }]);
    setBorrowerId(user?.id || '');

    async function loadData() {
      setLoadingData(true);
      try {
        const itemRes = await apiClient.get('/items?limit=100&isActive=true');
        if (itemRes.data?.success && Array.isArray(itemRes.data.data)) {
          const mapped: ItemOption[] = itemRes.data.data.map((it: any) => ({
            id: it.id,
            code: it.code,
            name: it.name,
            unit: it.unit,
            totalAvailable: typeof it.available === 'number' ? it.available : (it.totalAvailable ?? 0),
            category: it.category,
            imageUrl: it.imageUrl,
          }));
          setCatalogItems(mapped);
        }

        if (isPrivileged) {
          try {
            const userRes = await apiClient.get('/users');
            if (userRes.data?.success && Array.isArray(userRes.data.data)) {
              setUsers(userRes.data.data);
            }
          } catch {
            // Ignore if user listing is not allowed for non-admin
          }
        }
      } catch (err: any) {
        setErrorMessage(
          err.response?.data?.message || 'Không thể tải danh mục linh kiện khả dụng. Vui lòng thử lại.'
        );
      } finally {
        setLoadingData(false);
      }
    }

    loadData();
  }, [isOpen, todayStr, defaultReturnStr, user?.id, isPrivileged]);

  const backdropDismiss = useModalDismiss(isOpen, onClose, submitting);

  // Find item details
  const getItemById = useCallback(
    (id: string) => catalogItems.find((it) => it.id === id),
    [catalogItems]
  );

  const validItems = useMemo(() => itemsList.filter((it) => it.itemId), [itemsList]);
  const totalQuantity = useMemo(
    () => validItems.reduce((sum, it) => sum + (it.quantity || 0), 0),
    [validItems]
  );

  // Helpers for item row manipulation
  const handleAddItemRow = () => {
    setItemsList((prev) => [...prev, { itemId: '', quantity: 1 }]);
    setEditingRowIndex(itemsList.length);
  };

  const handleRemoveItemRow = (index: number) => {
    setItemsList((prev) => prev.filter((_, i) => i !== index));
    if (editingRowIndex === index) {
      setEditingRowIndex(null);
    } else if (editingRowIndex !== null && editingRowIndex > index) {
      setEditingRowIndex(editingRowIndex - 1);
    }
  };

  const handleItemChange = (index: number, itemId: string) => {
    setItemsList((prev) =>
      prev.map((row, i) => (i === index ? { ...row, itemId, quantity: 1 } : row))
    );
    setEditingRowIndex(null);
  };

  const handleQuantityChange = (index: number, qty: number) => {
    setItemsList((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const item = getItemById(row.itemId);
        const max = item && item.totalAvailable > 0 ? item.totalAvailable : 9999;
        const safeQty = Math.max(1, Math.min(qty, max));
        return { ...row, quantity: safeQty };
      })
    );
  };

  if (!isOpen) return null;

  // Form submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Basic validation
    if (!purpose.trim() || purpose.trim().length < 3) {
      setErrorMessage('Vui lòng nhập mục đích mượn (tối thiểu 3 ký tự).');
      return;
    }

    if (new Date(expectedReturnDate).getTime() < new Date(expectedBorrowDate).getTime()) {
      setErrorMessage('Ngày trả dự kiến phải bằng hoặc sau ngày mượn dự kiến.');
      return;
    }

    const validItems = itemsList.filter((it) => it.itemId && it.quantity > 0);
    if (validItems.length === 0) {
      setErrorMessage('Vui lòng chọn ít nhất 1 linh kiện/thiết bị hợp lệ cần mượn.');
      return;
    }

    // Check availability limit
    for (const row of validItems) {
      const item = getItemById(row.itemId);
      if (item && item.totalAvailable <= 0) {
        setErrorMessage(
          `Linh kiện "${item.name}" (${item.code}) hiện đã hết tồn kho khả dụng.`
        );
        return;
      }
      if (item && row.quantity > item.totalAvailable) {
        setErrorMessage(
          `Linh kiện "${item.name}" chỉ còn khả dụng ${item.totalAvailable} ${item.unit}. Số lượng yêu cầu (${row.quantity}) vượt quá tồn kho.`
        );
        return;
      }
    }

    // Aggregate duplicate items
    const aggregated = new Map<string, number>();
    for (const row of validItems) {
      aggregated.set(row.itemId, (aggregated.get(row.itemId) || 0) + row.quantity);
    }

    const payload = {
      borrowerId: isPrivileged && borrowerId ? borrowerId : user?.id,
      purpose: purpose.trim(),
      notes: notes.trim() || null,
      expectedBorrowDate,
      expectedReturnDate,
      handoverPhotoUrl: liveProofPhoto?.dataUrl || null,
      items: Array.from(aggregated.entries()).map(([itemId, quantity]) => ({
        itemId,
        quantity,
      })),
    };

    setSubmitting(true);
    try {
      let res;
      try {
        res = await apiClient.post('/borrow-requests', payload);
      } catch (err: any) {
        // If the request fails with 500 or 413 and a photo was attached, retry once without the large photo attachment
        if (
          payload.handoverPhotoUrl &&
          (!err.response || err.response.status >= 500 || err.response.status === 413)
        ) {
          console.warn('Retrying borrow request without raw photo attachment...');
          const { handoverPhotoUrl: _, ...cleanPayload } = payload;
          res = await apiClient.post('/borrow-requests', cleanPayload);
        } else {
          throw err;
        }
      }

      if (res?.data?.success) {
        onSuccess();
      } else {
        setErrorMessage(res?.data?.message || 'Không thể tạo phiếu mượn.');
      }
    } catch (err: any) {
      console.error('Create borrow request error:', err);
      setErrorMessage(
        err.response?.data?.message ||
          'Đã xảy ra lỗi khi tạo phiếu mượn. Vui lòng kiểm tra lại số lượng tồn kho khả dụng.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      {...backdropDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in"
    >
      <div className="relative w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[92vh] bg-white sm:rounded-2xl shadow-2xl border-0 sm:border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-200 bg-gradient-to-r from-blue-50 to-indigo-50 shrink-0">
          <div className="flex items-center space-x-2.5 sm:space-x-3">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-500/20 shrink-0">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-800 leading-tight">
                Tạo phiếu mượn linh kiện & thiết bị
              </h3>
              <p className="text-xs text-slate-500 hidden sm:block">
                Đăng ký mượn thiết bị phục vụ học tập, nghiên cứu và dự án
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-white rounded-lg transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content form */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 min-h-0">
            {/* Error banner */}
            {errorMessage && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start space-x-2.5">
                <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
                <div className="flex-1">{errorMessage}</div>
              </div>
            )}

          {/* Section 1: Borrower & Dates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Borrower */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Người mượn <span className="text-rose-500">*</span>
              </label>
              {isPrivileged && users.length > 0 ? (
                <div className="relative">
                  <select
                    value={borrowerId}
                    onChange={(e) => setBorrowerId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    required
                  >
                    <option value="">-- Chọn người mượn --</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({u.role}) {u.studentOrStaffId ? `- MSSV: ${u.studentOrStaffId}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-center space-x-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-700">
                  <User className="h-4 w-4 text-slate-400" />
                  <span className="font-medium">{user?.fullName || 'Người dùng hiện tại'}</span>
                  <span className="text-xs text-slate-400">({user?.role})</span>
                </div>
              )}
            </div>

            {/* Purpose */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Mục đích mượn <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px] text-slate-400">Gợi ý nhanh hoặc tự nhập</span>
              </div>

              {/* Quick Preset Purpose Chips */}
              <div className="flex flex-wrap gap-1.5 mb-2">
                {COMMON_PURPOSES.map((p) => {
                  const isSelected = purpose.startsWith(p);
                  return (
                    <button
                      type="button"
                      key={p}
                      onClick={() => {
                        setPurpose(p);
                        purposeInputRef.current?.focus();
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-xs font-semibold'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-800'
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    if (COMMON_PURPOSES.some((p) => purpose.startsWith(p))) {
                      setPurpose('');
                    }
                    purposeInputRef.current?.focus();
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                    purpose && !COMMON_PURPOSES.some((p) => purpose.startsWith(p))
                      ? 'bg-blue-50 text-blue-700 border border-blue-300 font-semibold'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700'
                  }`}
                >
                  Khác...
                </button>
              </div>

              <input
                ref={purposeInputRef}
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="VD: Thực hành Vi điều khiển, Đồ án tốt nghiệp..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                required
              />
            </div>

            {/* Expected borrow date */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center space-x-1.5">
                  <Calendar className="h-3.5 w-3.5 text-blue-600" />
                  <span>Ngày mượn dự kiến <span className="text-rose-500">*</span></span>
                </label>
                <span className="text-[10px] text-slate-400">Định dạng: Ngày/Tháng/Năm</span>
              </div>
              <DatePickerVi
                value={expectedBorrowDate}
                minDate={todayStr}
                onChange={handleBorrowDateChange}
                required
                testId="borrow-date-picker"
              />
            </div>

            {/* Expected return date */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center space-x-1.5">
                  <Clock className="h-3.5 w-3.5 text-amber-600" />
                  <span>Hạn trả dự kiến <span className="text-rose-500">*</span></span>
                </label>
                <span className="text-[10px] text-slate-400">Định dạng: Ngày/Tháng/Năm</span>
              </div>
              <DatePickerVi
                value={expectedReturnDate}
                minDate={expectedBorrowDate || todayStr}
                onChange={(val) => setExpectedReturnDate(val)}
                required
                testId="return-date-picker"
              />
            </div>
          </div>

          {/* Quick Presets & Duration Summary Toolbar */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center space-x-1.5 flex-wrap gap-y-1.5">
              <span className="text-[11px] font-semibold text-slate-500 mr-1 flex items-center space-x-1">
                <Zap className="h-3 w-3 text-amber-500" />
                <span>Hạn trả nhanh:</span>
              </span>
              {[
                { label: 'Trong ngày', days: 0 },
                { label: '3 ngày', days: 3 },
                { label: '1 tuần', days: 7 },
                { label: '2 tuần', days: 14 },
                { label: '1 tháng', days: 30 },
              ].map((preset) => {
                const isActive = borrowDurationDays === preset.days;
                return (
                  <button
                    type="button"
                    key={preset.label}
                    onClick={() => handleApplyPreset(preset.days)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Duration indicator pill */}
            {borrowDurationDays !== null && (
              <div
                className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-bold font-mono ${
                  borrowDurationDays < 0
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : borrowDurationDays === 0
                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                    : borrowDurationDays > 14
                    ? 'bg-orange-50 text-orange-700 border border-orange-200'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}
              >
                <span>
                  {borrowDurationDays < 0
                    ? '⚠️ Ngày trả không hợp lệ (trước ngày mượn)'
                    : borrowDurationDays === 0
                    ? '⚡ Mượn trong ngày (0 ngày)'
                    : `📅 Thời lượng: ${borrowDurationDays} ngày`}
                </span>
              </div>
            )}
          </div>

          {/* Section 2: Items List */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-2.5 gap-2">
              <div className="flex items-center space-x-2">
                <Layers className="h-4 w-4 text-blue-600 shrink-0" />
                <h4 className="text-xs sm:text-sm font-bold text-slate-800 uppercase tracking-wider">
                  Linh kiện yêu cầu
                </h4>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-xs font-bold font-mono">
                  {validItems.length} loại
                </span>
                {totalQuantity > 0 && (
                  <span className="text-xs text-slate-500 font-medium">
                    ({totalQuantity} món)
                  </span>
                )}
              </div>
              <div className="flex items-center space-x-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIsCameraModalOpen(true)}
                  className="inline-flex items-center space-x-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg transition-all shadow-2xs cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Quét Camera AI</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddItemRow}
                  className="inline-flex items-center space-x-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm linh kiện</span>
                </button>
              </div>
            </div>

            {loadingData ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Đang tải dữ liệu danh mục linh kiện...
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="p-6 text-center rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-500">
                Hiện chưa có linh kiện nào khả dụng trong kho để mượn.
              </div>
            ) : (
              <div className="space-y-2.5">
                {itemsList.map((row, index) => {
                  const selectedItem = getItemById(row.itemId);
                  const maxQty = selectedItem ? selectedItem.totalAvailable : 1;
                  const isEditing = editingRowIndex === index || !selectedItem;

                  if (!isEditing && selectedItem) {
                    return (
                      <div
                        key={index}
                        className="group p-3 rounded-xl border border-slate-200 bg-white hover:border-blue-300 hover:shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center space-x-3 min-w-0 flex-1">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 font-bold text-xs border border-blue-100">
                            #{index + 1}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center space-x-2 flex-wrap gap-y-0.5">
                              <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                                {selectedItem.code}
                              </span>
                              <span className="text-sm font-semibold text-slate-800 truncate" title={selectedItem.name}>
                                {selectedItem.name}
                              </span>
                            </div>
                            <div className="flex items-center space-x-2 text-xs text-slate-500 mt-1">
                              <span>Tồn khả dụng:</span>
                              <span
                                className={`font-semibold ${
                                  selectedItem.totalAvailable > 0 ? 'text-emerald-600' : 'text-rose-600'
                                }`}
                              >
                                {selectedItem.totalAvailable} {selectedItem.unit}
                              </span>
                              <span className="text-slate-300">|</span>
                              <button
                                type="button"
                                onClick={() => setEditingRowIndex(index)}
                                className="text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                              >
                                Đổi linh kiện
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Stepper & Actions */}
                        <div className="flex items-center justify-between sm:justify-end space-x-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                          <div className="flex items-center space-x-2">
                            <span className="text-xs text-slate-500">SL mượn:</span>
                            <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden shadow-2xs">
                              <button
                                type="button"
                                onClick={() => handleQuantityChange(index, row.quantity - 1)}
                                disabled={row.quantity <= 1}
                                className="px-2.5 py-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 transition-colors font-bold text-xs cursor-pointer"
                                title="Giảm 1"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={maxQty}
                                value={row.quantity}
                                onChange={(e) => handleQuantityChange(index, parseInt(e.target.value) || 1)}
                                className="w-12 text-center text-xs font-bold text-slate-800 bg-white border-x border-slate-200 py-1 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleQuantityChange(index, row.quantity + 1)}
                                disabled={row.quantity >= maxQty}
                                className="px-2.5 py-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 transition-colors font-bold text-xs cursor-pointer"
                                title="Tăng 1"
                              >
                                +
                              </button>
                            </div>
                            <span className="text-xs font-medium text-slate-600">{selectedItem.unit}</span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveItemRow(index)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Xóa linh kiện này"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  }

                  // Editing or new item row
                  return (
                    <div
                      key={index}
                      className="p-3.5 rounded-xl border-2 border-blue-200 bg-blue-50/30 transition-colors flex flex-col md:flex-row md:items-center gap-3"
                    >
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-semibold text-slate-700">
                            Linh kiện #{index + 1}
                          </label>
                          {selectedItem && (
                            <button
                              type="button"
                              onClick={() => setEditingRowIndex(null)}
                              className="text-[11px] text-slate-500 hover:text-slate-700 underline"
                            >
                              Giữ nguyên
                            </button>
                          )}
                        </div>
                        <SearchableItemSelect
                          items={catalogItems}
                          value={row.itemId}
                          selectedOtherIds={
                            new Set(
                              itemsList
                                .filter((r, i) => i !== index && r.itemId)
                                .map((r) => r.itemId)
                            )
                          }
                          onChange={(itemId) => handleItemChange(index, itemId)}
                        />
                      </div>

                      <div className="flex items-center justify-between md:justify-end gap-3">
                        <div className="w-28">
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Số lượng
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={maxQty}
                            value={row.quantity}
                            onChange={(e) =>
                              handleQuantityChange(index, parseInt(e.target.value) || 1)
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none"
                            required
                          />
                        </div>

                        {itemsList.length > 1 && (
                          <div className="self-end pb-1">
                            <button
                              type="button"
                              onClick={() => handleRemoveItemRow(index)}
                              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Xóa dòng này"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 3: Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center space-x-1.5">
              <FileText className="h-3.5 w-3.5 text-slate-400" />
              <span>Ghi chú thêm (tùy chọn)</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú thêm về điều kiện sử dụng, giáo viên phụ trách môn học..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          {/* Live Proof Photo Preview */}
          {liveProofPhoto && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                <span className="flex items-center space-x-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Bằng chứng ảnh chụp bàn giao thực tế (Live Camera)</span>
                </span>
                <span className="text-[11px] font-mono text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                  {liveProofPhoto.timestamp}
                </span>
              </div>
              <div className="relative rounded-lg overflow-hidden border border-emerald-300 max-h-44 flex items-center justify-center bg-black/5">
                <img
                  src={liveProofPhoto.dataUrl}
                  alt="Live Borrow Evidence"
                  className="max-h-44 object-contain rounded"
                />
              </div>
              <p className="text-[11px] text-emerald-700 flex items-center space-x-1">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Đã xác thực ảnh chụp trực tiếp tại chỗ. Hệ thống lưu kèm dấu thời gian thực chống gian lận.</span>
              </p>
            </div>
          )}
        </div>

        {/* Sticky Solid Bottom Action Bar */}
        <div
          className="shrink-0 bg-white border-t border-slate-200 px-4 py-3 sm:px-6 sm:py-3.5 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] z-20"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 12px)' }}
        >
          {errorMessage && (
            <div className="mb-2.5 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
              <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />
              <span className="font-medium truncate">{errorMessage}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-slate-500 hidden sm:block">
              {validItems.length > 0 ? (
                <span>
                  Đang chọn: <strong className="text-slate-800">{validItems.length} loại</strong> ({totalQuantity} món)
                </span>
              ) : (
                <span>Chưa chọn linh kiện</span>
              )}
            </div>
            <div className="flex items-center space-x-2 sm:space-x-3 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={submitting || loadingData || validItems.length === 0}
                className="flex-2 sm:flex-initial inline-flex items-center justify-center space-x-2 px-5 py-2.5 rounded-xl bg-blue-600 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Đang tạo phiếu...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      Xác nhận tạo phiếu ({validItems.length > 0 ? `${validItems.length} loại · ${totalQuantity} món` : 'Trống'})
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>

      {/* Camera Borrow Scanner Modal */}
      {isCameraModalOpen && (
        <CameraBorrowModal
          isOpen={isCameraModalOpen}
          onClose={() => setIsCameraModalOpen(false)}
          catalogItems={catalogItems}
          onApplyBorrowItems={handleApplyCameraItems}
        />
      )}
    </div>
  );
};

