import { Router, Request, Response, NextFunction } from 'express';
import { disposalService } from './disposal.service';
import { authenticate } from '../../middleware/auth';
import { authorizeRoles } from '../../middleware/rbac';
import { sendSuccess } from '../../shared/response';
import { AppError } from '../../shared/AppError';
import { UserRole } from '@prisma/client';
import {
  proposeDisposalSchema,
  approveDisposalSchema,
  executeDisposalSchema,
  queryDisposalSchema,
} from '@acm/shared';

export const disposalRouter = Router();

/**
 * GET /api/v1/disposal
 * Danh sách phiếu xử lý hàng tồn & thanh lý
 */
disposalRouter.get(
  '/',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.LAB_MANAGER, UserRole.TECHNICIAN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = queryDisposalSchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError('Dữ liệu truy vấn thanh lý không hợp lệ', 422, parsed.error.issues);
      }
      const result = await disposalService.getDisposals(parsed.data, req.user!);
      return sendSuccess(res, result, 'Danh sách đề xuất thanh lý hàng tồn');
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/disposal/propose
 * Bước 1: Tạo đề xuất xử lý hàng tồn / hỏng
 */
disposalRouter.post(
  '/propose',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.LAB_MANAGER, UserRole.TECHNICIAN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = proposeDisposalSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Dữ liệu đề xuất thanh lý không hợp lệ', 422, parsed.error.issues);
      }
      const result = await disposalService.proposeDisposal(parsed.data, req.user!);
      return sendSuccess(res, result, 'Đã tạo đề xuất thanh lý thành công', 201);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/disposal/:id/approve
 * Bước 2: Phê duyệt / Từ chối / Yêu cầu kiểm tra lại
 */
disposalRouter.patch(
  '/:id/approve',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.LAB_MANAGER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = approveDisposalSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Dữ liệu duyệt thanh lý không hợp lệ', 422, parsed.error.issues);
      }
      const result = await disposalService.approveDisposal(req.params.id, parsed.data, req.user!);
      return sendSuccess(res, result, 'Đã cập nhật trạng thái phê duyệt');
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/disposal/:id/execute
 * Bước 3 & 4: Thực hiện thanh lý, trừ kho OnHand và lưu lịch sử
 */
disposalRouter.post(
  '/:id/execute',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.LAB_MANAGER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = executeDisposalSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Dữ liệu thực hiện thanh lý không hợp lệ', 422, parsed.error.issues);
      }
      const result = await disposalService.executeDisposal(req.params.id, parsed.data, req.user!);
      return sendSuccess(res, result, 'Đã hoàn tất thanh lý và cập nhật số dư kho');
    } catch (err) {
      next(err);
    }
  }
);
