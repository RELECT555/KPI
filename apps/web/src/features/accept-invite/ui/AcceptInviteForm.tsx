import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { baseApi, setToken } from '@/shared/api';
import { errorMessage } from '@/shared/lib';
import { Button, Input, Label } from '@/shared/ui';
import { useInvitesAcceptMutation } from '@/entities/invite';

interface Props {
  /** The invite token read from the URL fragment. */
  token: string;
}

const MIN_PASSWORD = 8;

/**
 * Sets the password of an invited account and signs the person in. The fragment is wiped from the address
 * BEFORE the request: the token must not stay in history, a screenshot or a shared tab once it is spent.
 */
export function AcceptInviteForm({ token }: Props) {
  const { t } = useTranslation('invite');
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [accept, { isLoading }] = useInvitesAcceptMutation();
  const [formError, setFormError] = useState<string | null>(null);

  const schema = useMemo(
    () => z.object({ password: z.string().min(MIN_PASSWORD, t('password_short', { count: MIN_PASSWORD })) }),
    [t],
  );
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { password: '' } });

  const submit = handleSubmit(async ({ password }) => {
    setFormError(null);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    try {
      const session = await accept({ acceptInviteBodyInput: { token, password } }).unwrap();
      setToken(session.token);
      // A new session starts from an empty cache: nothing of a previous user.
      dispatch(baseApi.util.resetApiState());
      void navigate('/', { replace: true });
    } catch (err) {
      setFormError(errorMessage(err, t));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="invite-password">{t('password')}</Label>
        <Input
          id="invite-password"
          variant="soft"
          type="password"
          autoComplete="new-password"
          autoFocus
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? 'invite-password-error' : 'invite-password-hint'}
          {...register('password')}
        />
        {errors.password ? (
          <p id="invite-password-error" className="text-xs font-medium text-destructive">
            {errors.password.message}
          </p>
        ) : (
          <p id="invite-password-hint" className="text-xs text-muted-foreground">
            {t('password_hint', { count: MIN_PASSWORD })}
          </p>
        )}
      </div>

      {formError ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {formError}
        </p>
      ) : null}

      <Button type="submit" size="lg" className="h-11" disabled={isLoading}>
        {isLoading ? t('submitting') : t('submit')}
      </Button>
    </form>
  );
}
