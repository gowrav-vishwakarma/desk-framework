import { computed, provide, reactive, shallowRef, watch, type Ref, type ShallowRef } from 'vue';
import { routeLocationKey, routerViewLocationKey, useRouter, type RouteLocationNormalizedLoaded } from 'vue-router';

const ROUTE_KEYS = ['path', 'fullPath', 'name', 'params', 'query', 'hash', 'matched', 'meta', 'redirectedFrom', 'href'] as const;

/**
 * Give the components under a desk window their own route: it follows the router only while the window is on
 * screen, so a page kept alive in a background window never sees another window's address (its watchers on
 * `route.params` stay quiet). Built the way vue-router builds its own reactive route.
 */
export function provideDeskWindowRoute(active: Ref<boolean>): ShallowRef<RouteLocationNormalizedLoaded> {
  const router = useRouter();
  const own = shallowRef<RouteLocationNormalizedLoaded>(router.currentRoute.value);
  // The route and the window on screen change in the same tick; by the time this runs both are settled, so a
  // window left behind never takes the next window's route.
  watch([() => router.currentRoute.value, active], ([route, on]) => {
    if (on) own.value = route;
  });
  const fields = Object.fromEntries(ROUTE_KEYS.map((key) => [key, computed(() => (own.value as unknown as Record<string, unknown>)[key])]));
  provide(routeLocationKey, reactive(fields) as unknown as RouteLocationNormalizedLoaded);
  provide(routerViewLocationKey, own);
  // The window's own route, for the frame itself: `useRoute()` there would read the parent's (the router's) route.
  return own;
}
