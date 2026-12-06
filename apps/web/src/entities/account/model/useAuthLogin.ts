import { useCallback } from 'react';
import { useGeneratedAuthLoginMutation, type AuthLoginRequest } from '../api';

/**
 * `authLogin` with the credentials as the argument itself: the generated hook wants
 * `{ loginBodyInput }`, the screen has just `{ email, password }`. One adapter here keeps
 * the sign-in form independent of the generator's argument naming.
 */
export function useAuthLoginMutation() {
  const [trigger, result] = useGeneratedAuthLoginMutation();
  const login = useCallback((credentials: AuthLoginRequest) => trigger({ loginBodyInput: credentials }), [trigger]);
  return [login, result] as const;
}
