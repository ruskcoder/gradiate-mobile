/**
 * Web stand-in for the native cookie store. @react-native-cookies/cookies throws
 * as soon as it is imported on web, so this file must never import it.
 *
 * There is no WebView cookie jar in a browser, and pages can't read another
 * site's HttpOnly cookies, so there is nothing to read or clear here.
 */

export async function getCookieHeader(_url: string): Promise<string> {
  return '';
}

export async function clearAllCookies(): Promise<void> {}
