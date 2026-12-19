import { Link } from 'react-router-dom';
import { GooglePasswordReset } from '../../components/auth/ForgotPasswordModal';

export function ResetPasswordPage() {
  return (
    <main className="mx-auto max-w-md space-y-6 p-6">
      <h1 className="text-2xl font-bold">Reset password</h1>
      <GooglePasswordReset />
      <Link className="text-sm underline" to="/login">Back to sign in</Link>
    </main>
  );
}

export default ResetPasswordPage;
