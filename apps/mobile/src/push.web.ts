import type { Dict } from "./i18n";

/** The browser version of the app is only for development and has no push messages. */
export type Permission = "on" | "ask" | "blocked";
export const pushChannels = async (_t: Dict) => {};
export const pushState = async (): Promise<Permission> => "on";
export const registerPhone = async () => {};
export const forgetPhone = () => {};
export const askPush = async (_openSettings = false): Promise<Permission> => "on";
export const watchPhone = (_onBack: () => void) => () => {};
export const useTapped = (): { link: string; done: () => void } | null => null;
export const sampleNotice = async (_m: { title: string; body: string; link: string }, _inSec: number, _channelId?: string) => {};
