import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { apiClient } from '../services/api';
import { ShieldCheck, Cpu, ArrowRight, AlertCircle } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const res = await apiClient.post('/auth/login', { email, password });
      if (res.data.success) {
        login(res.data.data.token, res.data.data.user);
        navigate('/dashboard');
      } else {
        setError(res.data.message || 'Email hoặc mật khẩu không chính xác');
      }
    } catch (err: any) {
      // Fail closed: network errors must never create a local authenticated session.
      if (err.response) {
        setError(err.response.data?.message || 'Email hoặc mật khẩu không chính xác');
      } else if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
        setError('Máy chủ phản hồi quá chậm (có thể đang khởi động). Vui lòng thử lại sau.');
      } else {
        setError('Không thể kết nối máy chủ xác thực. Vui lòng thử lại sau.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-900">
      {/* Left decorative brand panel */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 bg-gradient-to-br from-navy-950 via-slate-900 to-navy-900 border-r border-slate-800/80 text-white relative overflow-hidden">
        {/* Subtle background glow */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-brand-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-center space-x-3 relative z-10">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 font-extrabold text-white shadow-soft text-sm">
            AIR
          </div>
          <div>
            <div className="text-base font-bold tracking-tight">AIR Components Manager</div>
            <div className="text-xs text-slate-400 font-medium">Hệ thống quản lý và kiểm kê linh kiện</div>
          </div>
        </div>

        <div className="max-w-md space-y-5 relative z-10">
          <div className="inline-flex items-center space-x-2 rounded-full border border-brand-400/20 bg-brand-500/10 px-3.5 py-1 text-xs text-brand-300 backdrop-blur-sm">
            <Cpu className="h-3.5 w-3.5 text-brand-400" />
            <span>Phòng Lab & Trung tâm AI Robotic</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl leading-tight">
            Quản lý linh kiện & thiết bị thông minh, chính xác và minh bạch.
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Giải pháp toàn diện kiểm soát tồn kho khả dụng thời gian thực, quản lý vòng đời mượn trả,
            đóng kit thực hành và truy vết kiểm toán tự động theo chuẩn ERP giáo dục.
          </p>

          <div className="pt-2 grid grid-cols-2 gap-3 text-xs text-slate-300">
            <div className="flex items-center space-x-2">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>Tồn kho thời gian thực</span>
            </div>
            <div className="flex items-center space-x-2">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />
              <span>Quy trình mượn trả khép kín</span>
            </div>
            <div className="flex items-center space-x-2">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span>Nhận diện linh kiện AI</span>
            </div>
            <div className="flex items-center space-x-2">
              <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
              <span>Nhật ký kiểm toán bất biến</span>
            </div>
          </div>
        </div>

        <div className="text-[11px] text-slate-400/90 leading-relaxed relative z-10 space-y-0.5 border-t border-slate-800/60 pt-4">
          <div className="font-medium text-slate-300">
            © 2026 AIR Components Manager - Hệ thống quản lý và kiểm kê linh kiện.
          </div>
          <div className="text-slate-400">
            Bản quyền thuộc về <span className="text-slate-200 font-medium">acmhtql-sys</span>,{' '}
            <span className="text-slate-200 font-medium">Phuong05122005</span> và{' '}
            <span className="text-slate-200 font-medium">minhanhhhhhhh</span>.
          </div>
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex w-full lg:w-1/2 items-center justify-center p-4 sm:p-12 bg-slate-50 min-h-screen">
        <div className="w-full max-w-md space-y-6 sm:space-y-7 rounded-2xl bg-white p-5 sm:p-10 shadow-modal border border-slate-200/80">
          <div>
            <div className="lg:hidden flex items-center space-x-2.5 mb-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 font-extrabold text-white text-xs">
                AIR
              </div>
              <div>
                <span className="text-sm font-bold text-slate-900 block leading-tight">AIR Components Manager</span>
                <span className="text-[10px] text-slate-500">Hệ thống quản lý và kiểm kê linh kiện</span>
              </div>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Đăng nhập hệ thống</h2>
            <p className="mt-1 text-xs text-slate-500">
              Nhập tài khoản để truy cập hệ thống quản lý và kiểm kê linh kiện
            </p>
          </div>

          {error && (
            <div className="flex items-center space-x-2.5 rounded-xl bg-rose-50 p-3.5 text-xs text-rose-700 border border-rose-200/80 shadow-xs">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span className="font-medium">{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email người dùng</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm sm:text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-all"
                placeholder="ten.nguoidung@acm.local"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">Mật khẩu</label>
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm sm:text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-all"
                placeholder="••••••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="flex w-full min-h-[44px] items-center justify-center space-x-2 rounded-xl bg-brand-600 py-2.5 px-4 text-xs font-bold text-white shadow-soft hover:bg-brand-700 active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-all disabled:opacity-70 cursor-pointer"
            >
              <span>{isLoading ? 'Đang xác thực...' : 'Đăng nhập vào hệ thống'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>Phiên bản v1.2.0-PROD</span>
            <span className="flex items-center space-x-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>Máy chủ Cloud sẵn sàng</span>
            </span>
          </div>

          <div className="lg:hidden text-center text-[10.5px] text-slate-400 pt-1 space-y-0.5 border-t border-slate-100/80">
            <div className="font-medium text-slate-600">© 2026 AIR Components Manager - Hệ thống quản lý và kiểm kê linh kiện</div>
            <div>Bản quyền: acmhtql-sys, Phuong05122005 và minhanhhhhhhh</div>
          </div>
        </div>
      </div>
    </div>
  );
};
