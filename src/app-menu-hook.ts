/**
 * Game context-menu hook for Steam clients that no longer expose
 * `().LibraryContextMenu`.
 *
 * The v4.0.1-beta.1 hook subclassed the menu component and returned
 * `{...element, type: Subclass}`. On client build 1797451042 the element
 * passed to CreateContextMenuInstance is a function component whose return
 * value is a React element (`$$typeof` is a symbol). Object spread drops that
 * symbol, and React then throws while creating the menu. MobX's observer also
 * seals `render` as a non-configurable instance property on first call, so a
 * subclass constructor cannot patch it safely.
 *
 * This hook leaves the React element untouched and wraps the menu class's
 * prototype `render` once. The wrapper only injects a menu item, and every
 * ThemeDeck failure is logged and contained.
 */

const HOOKED = Symbol("themedeckAppMenuHook");

type RenderFn = (this: unknown, ...args: unknown[]) => unknown;

export interface AppMenuLookup {
  findVar?: (filter: (candidate: unknown) => boolean) => unknown;
  findModuleByExport?: (filter: (candidate: unknown) => boolean) => unknown;
}

export interface AppMenuHookDeps {
  patchMenuItems: (tree: unknown, appId: number | null) => unknown;
  extractAppId: (value: unknown) => number | null;
}

interface Marked {
  [HOOKED]?: boolean;
}

interface HookState {
  active: boolean;
}

export function isAppMenuComponent(value: unknown): value is RenderFn {
  try {
    if (typeof value !== "function") return false;
    const proto = (value as { prototype?: object }).prototype;
    if (!proto) return false;
    const record = proto as {
      GetTargetApps?: unknown;
      BuildManageSubmenu?: unknown;
    };
    if (typeof record.GetTargetApps !== "function") return false;
    if (typeof record.BuildManageSubmenu !== "function") return false;
    const render = Object.getOwnPropertyDescriptor(proto, "render");
    return typeof render?.value === "function";
  } catch (error) {
    console.error("[ThemeDeck] app menu component check failed", error);
    return false;
  }
}

export function resolveAppMenuComponent(lookup: AppMenuLookup): unknown | null {
  if (typeof lookup.findVar === "function") {
    try {
      const found = lookup.findVar((candidate) => isAppMenuComponent(candidate));
      if (isAppMenuComponent(found)) return found;
    } catch (error) {
      console.error("[ThemeDeck] findVar app menu lookup failed", error);
    }
  }

  if (typeof lookup.findModuleByExport !== "function") return null;

  try {
    const module = lookup.findModuleByExport((candidate) => isAppMenuComponent(candidate));
    if (isAppMenuComponent(module)) return module;
    if (module && typeof module === "object") {
      for (const candidate of Object.values(module as Record<string, unknown>)) {
        if (isAppMenuComponent(candidate)) return candidate;
      }
    }
  } catch (error) {
    console.error("[ThemeDeck] app menu module lookup failed", error);
  }

  return null;
}

export function hookAppMenuRender(
  component: unknown,
  deps: AppMenuHookDeps
): (() => void) | null {
  if (!isAppMenuComponent(component)) {
    console.warn("[ThemeDeck] refusing to hook a component that is not an app menu");
    return null;
  }

  const proto = component.prototype as Marked & { render?: RenderFn };
  if (proto[HOOKED]) {
    console.warn("[ThemeDeck] app menu render is already hooked");
    return null;
  }

  const descriptor = Object.getOwnPropertyDescriptor(proto, "render");
  if (!descriptor || typeof descriptor.value !== "function" || descriptor.configurable === false) {
    console.warn("[ThemeDeck] app menu render cannot be hooked safely", {
      configurable: descriptor?.configurable ?? null,
      getter: typeof descriptor?.get === "function",
      value: typeof descriptor?.value === "function",
    });
    return null;
  }

  const original = descriptor.value as RenderFn;
  const state: HookState = { active: true };
  const rendering = new WeakSet<object>();

  const inject = (instance: unknown, result: unknown): unknown => {
    if (!state.active) return result;
    try {
      const appId = deps.extractAppId(
        (instance as { props?: { overview?: { appid?: unknown } } } | null)?.props?.overview?.appid
      );
      deps.patchMenuItems(result, appId);
    } catch (error) {
      console.error("[ThemeDeck] context menu item injection failed", error);
    }
    return result;
  };

  const seal = (real: RenderFn): RenderFn => {
    let entered = false;
    const wrapped: RenderFn = function (this: unknown, ...args: unknown[]) {
      if (entered) {
        console.error("[ThemeDeck] recursive app menu render; skipping ThemeDeck injection");
        return undefined;
      }
      entered = true;
      try {
        return inject(this, real.apply(this, args));
      } finally {
        entered = false;
      }
    };
    (wrapped as Marked)[HOOKED] = true;
    return wrapped;
  };

  const wrappedRender: RenderFn = function (this: unknown, ...args: unknown[]) {
    const self = this;
    const trackable = !!self && (typeof self === "object" || typeof self === "function");
    if (trackable && rendering.has(self as object)) {
      console.error("[ThemeDeck] recursive app menu render; skipping ThemeDeck injection");
      return undefined;
    }
    if (trackable) rendering.add(self as object);
    const previousDefine = Object.defineProperty;
    let sealed = false;
    try {
      Object.defineProperty = function defineProperty(
        obj: object,
        prop: PropertyKey,
        desc: PropertyDescriptor
      ) {
        if (
          obj === self &&
          prop === "render" &&
          desc &&
          typeof desc.value === "function" &&
          !(desc.value as Marked)[HOOKED]
        ) {
          desc = { ...desc, value: seal(desc.value as RenderFn) };
          sealed = true;
        }
        return previousDefine.call(Object, obj, prop, desc);
      } as typeof Object.defineProperty;
    } catch (error) {
      console.error("[ThemeDeck] unable to intercept lazy menu render", error);
      Object.defineProperty = previousDefine;
    }

    try {
      const result = original.apply(this, args);
      return sealed ? result : inject(this, result);
    } finally {
      Object.defineProperty = previousDefine;
      if (trackable) rendering.delete(self as object);
    }
  };

  try {
    Object.defineProperty(proto, "render", {
      configurable: true,
      enumerable: descriptor.enumerable,
      writable: true,
      value: wrappedRender,
    });
    proto[HOOKED] = true;
  } catch (error) {
    console.error("[ThemeDeck] failed to install app menu render hook", error);
    return null;
  }

  let restored = false;
  return () => {
    state.active = false;
    if (restored) return;
    restored = true;
    try {
      if (proto.render === wrappedRender) {
        Object.defineProperty(proto, "render", descriptor);
      }
      delete proto[HOOKED];
    } catch (error) {
      console.error("[ThemeDeck] failed to remove app menu render hook", error);
    }
  };
}
