import { router } from 'expo-router';
import type { Href } from 'expo-router';

/**
 * Close / back button handler that Doesn't Blow Up™.
 *
 * router.back() emits a noisy "The action 'GO_BACK' was not handled by
 * any navigator" warning when the current screen is the first entry
 * in the stack (deep links, web-platform fresh loads, or a modal
 * opened as the initial route). We check canGoBack() first and fall
 * back to an explicit safe route — almost always Home.
 */
export function goBackOr(fallback: Href = '/(tabs)'): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback);
  }
}
