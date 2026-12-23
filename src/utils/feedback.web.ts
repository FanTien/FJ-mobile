import { webLayout } from '@/config/layout';
import type { AlertButton } from 'react-native';

// A native HTML dialog holds focus, makes the page inert and restores focus on close.
let active: HTMLDialogElement | undefined;
let toast: HTMLDivElement | undefined;

export function clearFeedback() {
  active?.close();
  active?.remove();
  active = undefined;
}

function notify(title: string, message: string) {
  toast?.remove();
  const box = document.createElement('div');
  toast = box;
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483647;box-sizing:border-box;width:max-content;max-width:92vw;padding:16px 22px;border-radius:14px;background:#182139;color:white;font:15px/1.5 system-ui;overflow-wrap:anywhere;white-space:pre-line;box-shadow:0 6px 28px #10182833';
  document.body.append(box);
  box.textContent = [title, message].filter(Boolean).join('\n');
  window.setTimeout(() => box.remove(), 5500);
}

function alert(title: string, message = '', buttons?: AlertButton[], options?: { onDismiss?: () => void }) {
  if (!buttons?.length) return notify(title, message);
  if (active) return;
  const dialog = document.createElement('dialog');
  active = dialog;
  dialog.style.cssText = 'box-sizing:border-box;width:min(440px,92vw);max-height:86vh;overflow:auto;border:0;border-radius:18px;padding:24px;font:16px/1.5 system-ui;color:#17213b;overflow-wrap:anywhere;box-shadow:0 16px 70px #0f172a44';
  dialog.style.fontSize = webLayout.bodySize + 'px';
  const heading = document.createElement('h2');
  heading.id = 'findjob-dialog-title';
  heading.style.cssText = 'margin:0;font-size:1.25em';
  heading.textContent = title;
  dialog.setAttribute('aria-labelledby', heading.id);
  const body = document.createElement('p');
  body.textContent = message;
  body.style.cssText = 'white-space:pre-line;color:#475569;margin:12px 0 24px';
  body.id = 'findjob-dialog-message';
  dialog.setAttribute('aria-describedby', body.id);
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end';
  const cancel = buttons.find(item => item.style === 'cancel');
  const dismiss = cancel ?? (buttons.length === 1 && buttons[0].style !== 'destructive' ? buttons[0] : undefined);
  function finish(item?: AlertButton) {
    if (active !== dialog) return;
    clearFeedback();
    if (item) item.onPress?.();
    else options?.onDismiss?.();
  }
  dialog.oncancel = event => {
    event.preventDefault();
    finish(dismiss);
  };
  for (const item of buttons) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.text ?? 'OK';
    const color = item.style === 'destructive' ? '#b91c1c' : '#4f46e5';
    button.style.cssText = 'cursor:pointer;min-height:44px;padding:10px 18px;border:0;border-radius:10px;font:600 15px system-ui;outline-offset:3px';
    button.style.background = item === cancel ? '#eef2ff' : color;
    button.style.color = item === cancel ? '#334155' : 'white';
    button.autofocus = item === dismiss;
    button.onmouseenter = () => { button.style.filter = 'brightness(0.93)'; };
    button.onmouseleave = () => { button.style.filter = ''; };
    button.onclick = () => finish(item);
    actions.append(button);
  }
  dialog.append(heading, body, actions);
  document.body.append(dialog);
  dialog.showModal();
}

export const Alert = { alert };
