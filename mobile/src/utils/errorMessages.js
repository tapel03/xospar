// All user-facing error text lives here. Edit the wording in this file only.
// friendlyError(err, context) turns any error into a short, plain message.
// context: 'login' | 'signup' | 'forgot' | 'otp' | 'resend' | 'reset' | 'save' | 'ai' | 'voice' | 'export' | 'upload' | 'permission' | undefined

export const ERRORS = {
  network: 'No internet connection. Check your connection and try again.',
  timeout: 'The server took too long to answer. Please try again.',
  server: 'Something went wrong on our side. Please try again in a few minutes.',
  tooMany: 'Too many attempts. Please wait a minute and try again.',
  unauthorized: 'Your session has expired. Please sign in again.',
  generic: 'Something went wrong. Please try again.',

  login: {
    401: 'Incorrect email or password.',
    404: 'We could not find an account with that email.',
    403: 'This account is not allowed to sign in. Contact support for help.',
    mfa: 'Enter the code we sent to your email to finish signing in.',
  },
  signup: {
    409: 'An account with this email already exists. Try signing in instead.',
    400: 'Check your details and try again.',
    422: 'Check your details and try again.',
  },
  forgot: {
    404: 'We could not send a code to that email.',
    400: 'Enter a valid email address.',
  },
  otp: {
    400: 'That code is not right. Check it and try again.',
    401: 'That code is not right. Check it and try again.',
    410: 'That code has expired. Tap Resend code to get a new one.',
    404: 'That code is not valid any more. Tap Resend code to get a new one.',
  },
  resend: {
    default: 'We could not send a new code. Please try again.',
  },
  reset: {
    400: 'That password is not accepted. Use at least 8 characters.',
    401: 'Your reset link has expired. Start again from Forgot password.',
    410: 'Your reset link has expired. Start again from Forgot password.',
  },
  save: { default: 'Your last change could not be saved. We will keep trying when you are back online.' },
  ai: {
    default: 'The mentor could not answer right now. Please try again.',
    413: 'An attachment is too big. Each file must be 3 MB or smaller, and all of them together 15 MB or less.',
    415: 'One of the files is not supported. Use photos, PDF, Word (.docx), text or CSV files.',
    422: 'One of the files could not be read. It may be damaged.',
    429: "You've used all of today's AI messages. They reset tomorrow.",
    502: 'The AI is busy or out of credit right now. Please try again in a few minutes.',
    503: 'The AI mentor is not set up on the server yet.',
  },
  voice: {
    default: 'Voice typing could not finish. Please try again.',
    413: 'That recording is too long. Keep it under 3 minutes.',
    415: 'The server could not read that recording. Please try again.',
    424: 'Voice typing is not set up on the server yet.',
    429: "You've used all of today's voice typing. It resets tomorrow.",
    502: 'The voice service is busy right now. Please try again in a few minutes.',
  },
  export: { default: 'The export could not be completed. Please try again.' },
  upload: { default: 'That file could not be added. Try a different file.' },
  permission: { default: 'Edgeline does not have permission. Turn it on in your phone settings and try again.' },

  validation: {
    email: 'Enter a valid email address.',
    password: 'Use at least 8 characters for your password.',
    passwordMatch: 'The passwords do not match.',
    code: 'Enter the 6-digit code from your email.',
    required: 'This field is required.',
  },
};

/** Short, plain message for any error. Never shows URLs or stack traces. */
export function friendlyError(err, context) {
  const code = err && err.code;
  const status = err && err.status;

  if (code === 'network_error') return ERRORS.network;
  if (code === 'timeout') return ERRORS.timeout;

  const group = context && ERRORS[context];
  if (group && typeof group === 'object' && status && group[status]) return group[status];
  if (status === 429) return ERRORS.tooMany;
  if (group && typeof group === 'object') {
    if (status && status >= 500) return ERRORS.server;
    if (group.default) return group.default;
  }

  if (status === 401) return ERRORS.unauthorized;
  if (status && status >= 500) return ERRORS.server;

  // A short message written by our own server for a 4xx is safe to show.
  const serverMsg = err && err.body && typeof err.body.message === 'string' ? err.body.message : '';
  if (status && status >= 400 && status < 500 && serverMsg && serverMsg.length <= 140) return serverMsg;

  return ERRORS.generic;
}