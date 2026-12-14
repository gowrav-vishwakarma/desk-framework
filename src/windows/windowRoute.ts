import { computed, provide, reactive, shallowRef, watch, type Ref } from 'vue';
import { routeLocationKey, routerViewLocationKey, useRouter, type RouteLocationNormalizedLoaded } from 'vue-router';

const ROUTE_KEYS = ['path', 'fullPath', 'name', 'params', 'query', 'hash', 'matched', 'meta', 'redirectedFrom', 'href'] as const;

/**
 * Give the components under a desk window their own route: it follows the router only while the window is on
 * screen, so a page kept alive in a background window never sees another window's address (its watchers on
 * `route.params` stay quiet). Built the way vue-router builds its own reactive route.
 */
export function provideDeskWindowRoute(active: Ref<boolean>): void {
  const router = useRouter();
  const own = shallowRef<RouteLocationNormalizedLoaded>(router.currentRoute.value);
  watch(
    () => router.currentRoute.value,
    (route) => {
      if (active.value) own.value = route;
    },
    { flush: 'sync' },
  );
  watch(active, (on) => {
    if (on) own.value = router.currentRoute.value;
  }, { flush: 'sync' });
  const fields = Object.fromEntries(ROUTE_KEYS.map((key) => [key, computed(() => (own.value as unknown as Record<string, unknown>)[key])]));
  provide(routeLocationKey, reactive(fields) as unknown as RouteLocationNormalizedLoaded);
  provide(routerViewLocationKey, own);
}
