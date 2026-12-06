import { useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { baseApi, setToken } from '@/shared/api';
import { Button, Input, Label } from '@/shared/ui';
import { useAuthLoginMutation } from '@/entities/account';
import { safeNextPath } from '../lib/safeNextPath';
import { loginErrorMessage } from '../model/login-error';

export interface DemoAccount {
  label: string;
  email: string;
}

interface Props {
  /** `/login?reason=disabled`: the session ended because the account was disabled. */
  accountDisabled?: boolean;
  /** Dev mock only: one click fills the email. */
  demoAccounts?: readonly DemoAccount[];
}

/**
 * Sign-in with email and password. The server throttles and never says which
 * half was wrong; the answer is written under the button, not toasted. A 401
 * is the ANSWER of this screen (`OWN_401` in baseQuery): the page does not reload.
 */
export function LoginForm({ accountDisabled = false, demoAccounts }: Props) {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const dispatch = useDispatch();
  const [showPassword, setShowPassword] = useState(false);
  const [login, { isLoading }] = useAuthLoginMutation();
  const [formError, setFormError] = useState<string | null>(
    accountDisabled ? t('errors:auth.account_disabled') : null,
  );

  const schema = useMemo(
    () =>
      z.object({
        email: z.string().trim().min(1, t('email_required')),
        password: z.string().min(1, t('password_required')),
      }),
    [t],
  );
  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors },
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const session = await login({ email: values.email, password: values.password }).unwrap();
      setToken(session.token);
      // A new session starts from an empty cache: nothing of a previous user.
      dispatch(baseApi.util.resetApiState());
      void navigate(safeNextPath(params.get('next')), { replace: true });
    } catch (err) {
      setFormError(loginErrorMessage(err, t));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="login-email">{t('email')}</Label>
        <Input
          id="login-email"
          variant="soft"
          type="email"
          autoComplete="username"
          autoFocus
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? 'login-email-error' : undefined}
          {...register('email')}
        />
        {errors.email ? (
          <p id="login-email-error" className="text-xs font-medium text-destructive">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="login-password">{t('password')}</Label>
        <div className="relative">
          <Input
            id="login-password"
            variant="soft"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
            className="pr-10"
            {...register('password')}
          />
          <button
            type="button"
            aria-pressed={showPassword}
            aria-label={showPassword ? t('hide_password') : t('show_password')}
            onClick={() => setShowPassword((v) => !v)}
            className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-md text-muted-foreground transition-colors duration-[80ms] outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {errors.password ? (
          <p id="login-password-error" className="text-xs font-medium text-destructive">
            {errors.password.message}
          </p>
        ) : null}
      </div>

      {formError ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {formError}
        </p>
      ) : null}

      <Button type="submit" size="lg" className="h-11" disabled={isLoading}>
        {isLoading ? t('submitting') : t('submit')}
      </Button>

      {demoAccounts?.length ? (
        <div className="flex flex-col gap-2 border-t pt-4">
          <p className="text-sm font-medium">{t('mock.title')}</p>
          <p className="text-sm text-muted-foreground">{t('mock.hint')}</p>
          <div className="flex flex-wrap gap-2">
            {demoAccounts.map((account) => (
              <Button
                key={account.email}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setValue('email', account.email, { shouldValidate: true });
                  setFocus('password');
                }}
              >
                {account.label}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </form>
  );
}
