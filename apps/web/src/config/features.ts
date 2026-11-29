/**
 * Feature Flag Configuration for ACM Web
 *
 * Giai đoạn Step 4B.2B (Mock-Verified Stage):
 * Mọi thao tác Ghi (POST, PUT, PATCH) đối với Location phải được bảo vệ
 * và vô hiệu hóa mặc định tại runtime trừ khi VITE_ENABLE_LOCATION_WRITES=true.
 */

export const isLocationWriteEnabled = (): boolean => {
  if (import.meta.env.VITE_STAGING_READ_ONLY === 'true') return false;
  return import.meta.env.VITE_ENABLE_LOCATION_WRITES !== 'false';
};

/**
 * Giai đoạn Step 4B.3B (Mock-Verified Stage):
 * Mọi thao tác Ghi (POST) đối với Stock Transactions (IMPORT, EXPORT, TRANSFER, ADJUSTMENT)
 * Bật mặc định trừ khi ở chế độ STAGING_READ_ONLY hoặc VITE_ENABLE_STOCK_TRANSACTION_WRITES === 'false'.
 */
export const isStockTransactionWriteEnabled = (): boolean => {
  if (import.meta.env.VITE_STAGING_READ_ONLY === 'true') return false;
  return import.meta.env.VITE_ENABLE_STOCK_TRANSACTION_WRITES !== 'false';
};

/**
 * Giai đoạn Step S2C-3A:
 * Nghiệp vụ Điều chỉnh kho (ADJUSTMENT).
 * Bật mặc định trừ khi ở chế độ STAGING_READ_ONLY hoặc VITE_ENABLE_STOCK_ADJUSTMENT === 'false'.
 */
export const isStockAdjustmentEnabled = (): boolean => {
  if (import.meta.env.VITE_STAGING_READ_ONLY === 'true') return false;
  return import.meta.env.VITE_ENABLE_STOCK_ADJUSTMENT !== 'false';
};

/**
 * AI Camera-Assisted Component Return & Borrow (Parallel Track):
 * Chế độ nhận diện linh kiện qua camera để hỗ trợ hoàn trả & mượn nhanh.
 * Kích hoạt mặc định trừ khi bị vô hiệu hóa rõ ràng qua VITE_ENABLE_CAMERA_RETURN=false.
 */
export const isCameraReturnEnabled = (): boolean => {
  return import.meta.env.VITE_ENABLE_CAMERA_RETURN !== 'false';
};
