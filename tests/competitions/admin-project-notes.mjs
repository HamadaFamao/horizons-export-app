import { build } from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('tests/competitions/.runtime', { recursive: true });

const projectNotesTestShimsPlugin = {
  name: 'project-notes-test-shims',
  setup(b) {
    b.onResolve(
      {
        filter: /^@\/(lib\/supabaseClient|contexts\/AuthContext|contexts\/AdminPermissionsContext|components\/ui\/(use-toast|dialog|checkbox|avatar))$/,
      },
      (args) => ({
        path: args.path,
        namespace: 'project-notes-shim',
      })
    );

    b.onLoad({ filter: /.*/, namespace: 'project-notes-shim' }, (args) => {
      if (args.path === '@/lib/supabaseClient') {
        return {
          loader: 'js',
          contents: `
            const state = () => (globalThis.__PN_TEST_STATE__ ||= {});
            export const supabase = {
              rpc(fnName, params) {
                const fn = state().rpcHandler;
                if (typeof fn === 'function') return Promise.resolve(fn(fnName, params));
                return Promise.resolve({ data: null, error: null });
              },
              auth: {
                getUser() {
                  const user = state().auth?.user || null;
                  return Promise.resolve({ data: { user }, error: null });
                },
              },
              storage: {
                from(bucket) {
                  return {
                    upload(path, file, opts) {
                      const fn = state().storageUploadHandler;
                      if (typeof fn === 'function') return Promise.resolve(fn(bucket, path, file, opts));
                      return Promise.resolve({ data: { path }, error: null });
                    },
                    createSignedUrl(path, expires) {
                      const fn = state().storageSignedUrlHandler;
                      if (typeof fn === 'function') return Promise.resolve(fn(bucket, path, expires));
                      return Promise.resolve({ data: { signedUrl: 'https://signed.example/' + path }, error: null });
                    },
                    remove(paths) {
                      const fn = state().storageRemoveHandler;
                      if (typeof fn === 'function') return Promise.resolve(fn(bucket, paths));
                      return Promise.resolve({ data: paths, error: null });
                    },
                  };
                },
              },
            };
          `,
        };
      }

      if (args.path === '@/contexts/AuthContext') {
        return {
          loader: 'js',
          contents: `
            const DEFAULT_AUTH = { user: null };
            export function useAuth() {
              return globalThis.__PN_TEST_STATE__?.auth || DEFAULT_AUTH;
            }
          `,
        };
      }

      if (args.path === '@/contexts/AdminPermissionsContext') {
        return {
          loader: 'js',
          contents: `
            const DEFAULT_PERMS = {};
            export function useAdminPermissions() {
              return globalThis.__PN_TEST_STATE__?.adminPerms || DEFAULT_PERMS;
            }
          `,
        };
      }

      if (args.path === '@/components/ui/use-toast') {
        return {
          loader: 'js',
          contents: `
            const stableToast = (payload) => {
              if (globalThis.__PN_TEST_STATE__?.toasts) {
                globalThis.__PN_TEST_STATE__.toasts.push(payload);
              }
            };
            const toastApi = { toast: stableToast };
            export function useToast() {
              return toastApi;
            }
          `,
        };
      }

      if (args.path === '@/components/ui/dialog') {
        return {
          loader: 'js',
          contents: `
            import React from 'react';
            export function Dialog({ open, children }) {
              if (!open) return null;
              return React.createElement('div', { 'data-dialog-open': 'true' }, children);
            }
            export function DialogPortal({ children }) { return children; }
            export function DialogOverlay() { return null; }
            export function DialogTrigger({ children }) { return children; }
            export function DialogClose({ children, ...props }) {
              return React.createElement('button', { type: 'button', ...props }, children);
            }
            export const DialogContent = React.forwardRef(({ children, className = '', ...props }, ref) =>
              React.createElement('div', { ref, role: 'dialog', 'aria-modal': 'true', className, ...props }, children)
            );
            export function DialogHeader({ children, className = '', ...props }) {
              return React.createElement('div', { className, ...props }, children);
            }
            export function DialogFooter({ children, className = '', ...props }) {
              return React.createElement('div', { className, ...props }, children);
            }
            export const DialogTitle = React.forwardRef(({ children, className = '', ...props }, ref) =>
              React.createElement('h2', { ref, className, ...props }, children)
            );
            export const DialogDescription = React.forwardRef(({ children, className = '', ...props }, ref) =>
              React.createElement('p', { ref, className, ...props }, children)
            );
          `,
        };
      }

      if (args.path === '@/components/ui/checkbox') {
        return {
          loader: 'js',
          contents: `
            import React from 'react';
            export const Checkbox = React.forwardRef(({ checked = false, onCheckedChange, className = '', ...props }, ref) =>
              React.createElement('button', {
                ref,
                type: 'button',
                role: 'checkbox',
                'aria-checked': String(Boolean(checked)),
                className,
                onClick: (e) => {
                  e?.stopPropagation?.();
                  onCheckedChange?.(!checked);
                },
                ...props,
              })
            );
          `,
        };
      }

      if (args.path === '@/components/ui/avatar') {
        return {
          loader: 'js',
          contents: `
            import React from 'react';
            export const Avatar = React.forwardRef(({ children, className = '', ...props }, ref) =>
              React.createElement('div', { ref, className, ...props }, children)
            );
            export const AvatarImage = React.forwardRef(({ className = '', alt = '', ...props }, ref) =>
              React.createElement('img', { ref, className, alt, ...props })
            );
            export const AvatarFallback = React.forwardRef(({ children, className = '', ...props }, ref) =>
              React.createElement('span', { ref, className, ...props }, children)
            );
          `,
        };
      }

      return null;
    });
  },
};

await build({
  entryPoints: ['tests/competitions/admin-project-notes.test.jsx'],
  outfile: 'tests/competitions/.runtime/admin-project-notes.test.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  plugins: [projectNotesTestShimsPlugin],
  alias: { '@': './src' },
  loader: { '.css': 'empty' },
  logLevel: 'warning',
});

await import('./.runtime/admin-project-notes.test.mjs');
