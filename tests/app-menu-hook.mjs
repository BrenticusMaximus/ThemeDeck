import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const source = fs.readFileSync(new URL("../src/app-menu-hook.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const hook = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const { hookAppMenuRender, isAppMenuComponent, resolveAppMenuComponent } = hook;
const MENU_KEY = "themedeck-change-music";
const ELEMENT = Symbol.for("react.transitional.element");

function menuResult(children = [{ onSelected() {} }, { onSelected() { return "AppProperties"; } }]) {
  return {
    $$typeof: ELEMENT,
    props: { children },
  };
}

function itemCount(tree) {
  const children = tree?.props?.children;
  if (!Array.isArray(children)) return 0;
  return children.filter((entry) => entry?.key === MENU_KEY).length;
}

function installPatch(log = []) {
  return (tree, appId) => {
    log.push(appId);
    const children = tree?.props?.children;
    if (!Array.isArray(children)) return null;
    for (let index = children.length - 1; index >= 0; index -= 1) {
      if (children[index]?.key === MENU_KEY) children.splice(index, 1);
    }
    children.push({ key: MENU_KEY, appId });
    return appId;
  };
}

function plainMenu(appId = 42) {
  class AppMenu {
    constructor(props) {
      this.props = props;
    }
    render() {
      return menuResult();
    }
    GetTargetApps() {}
    BuildManageSubmenu() {}
  }
  return { AppMenu, props: { overview: { appid: appId } } };
}

function observedMenu(appId = 42) {
  const { AppMenu } = plainMenu(appId);
  const original = AppMenu.prototype.render;
  AppMenu.prototype.render = function observerRender() {
    const reactive = function reactiveRender() {
      return original.call(this);
    };
    Object.defineProperty(this, "render", {
      configurable: false,
      writable: false,
      value: reactive,
    });
    return this.render();
  };
  return { AppMenu, props: { overview: { appid: appId } } };
}

const errors = [];
const originalError = console.error;
console.error = (...args) => {
  errors.push(args.map(String).join(" "));
  originalError(...args);
};

// --- malformed / missing modules ---
assert.equal(isAppMenuComponent(undefined), false);
assert.equal(isAppMenuComponent(null), false);
assert.equal(isAppMenuComponent({}), false);
assert.equal(isAppMenuComponent(function notAMenu() {}), false);
assert.equal(
  resolveAppMenuComponent({
    findVar: () => {
      throw new Error("findVar exploded");
    },
    findModuleByExport: () => undefined,
  }),
  null
);
assert.equal(
  resolveAppMenuComponent({
    findModuleByExport: () => {
      throw new Error("module walk exploded");
    },
  }),
  null
);
assert.equal(resolveAppMenuComponent({}), null);
assert.equal(hookAppMenuRender(undefined, { patchMenuItems() {}, extractAppId: (value) => value }), null);
assert.equal(hookAppMenuRender(function noPrototypeMethods() {}, { patchMenuItems() {}, extractAppId: (value) => value }), null);

class GetterRender {
  get render() {
    const value = () => menuResult();
    Object.defineProperty(this, "render", { configurable: true, writable: true, value });
    return value;
  }
  GetTargetApps() {}
  BuildManageSubmenu() {}
}
assert.equal(isAppMenuComponent(GetterRender), false);
const getterInstance = new GetterRender();
assert.equal(itemCount(getterInstance.render()), 0);
assert.equal(typeof getterInstance.render, "function");

class FrozenRender {
  render() { return menuResult(); }
  GetTargetApps() {}
  BuildManageSubmenu() {}
}
Object.defineProperty(FrozenRender.prototype, "render", {
  configurable: false,
  writable: false,
  value: FrozenRender.prototype.render,
});
assert.equal(
  hookAppMenuRender(FrozenRender, { patchMenuItems: installPatch(), extractAppId: (value) => value || null }),
  null
);
assert.equal(itemCount(new FrozenRender().render()), 0);

// --- previously supported: plain prototype render ---
{
  const { AppMenu, props } = plainMenu(570);
  const calls = [];
  const unhook = hookAppMenuRender(AppMenu, {
    patchMenuItems: installPatch(calls),
    extractAppId: (value) => Number(value) || null,
  });
  assert.equal(typeof unhook, "function");
  assert.equal(hookAppMenuRender(AppMenu, { patchMenuItems() {}, extractAppId: () => null }), null, "second init does not wrap again");

  const first = new AppMenu(props);
  const opened = first.render();
  assert.equal(itemCount(opened), 1);
  assert.equal(opened.props.children.at(-1).appId, 570);
  first.render();
  first.render();
  assert.equal(itemCount(first.render()), 1, "repeated renders do not duplicate the entry");

  const other = new AppMenu({ overview: { appid: "730" } });
  assert.equal(other.render().props.children.find((entry) => entry.key === MENU_KEY).appId, 730);

  unhook();
  assert.equal(itemCount(first.render()), 0, "teardown stops injection");
  const rehook = hookAppMenuRender(AppMenu, {
    patchMenuItems: installPatch(),
    extractAppId: (value) => Number(value) || null,
  });
  const reopened = new AppMenu({ overview: { appid: 10 } });
  assert.equal(itemCount(reopened.render()), 1);
  rehook();
  assert.equal(itemCount(new AppMenu({ overview: { appid: 10 } }).render()), 0);
  assert.deepEqual(calls.filter((id) => id === 570).length > 0, true);
}

// --- current client: observer seals a non-configurable instance render ---
{
  const { AppMenu, props } = observedMenu(42);
  const nativeDefine = Object.defineProperty;
  const calls = [];
  const unhook = hookAppMenuRender(AppMenu, {
    patchMenuItems: installPatch(calls),
    extractAppId: (value) => (typeof value === "number" ? value : null),
  });
  const elementType = AppMenu;
  function wrapper(nextProps) {
    return {
      $$typeof: ELEMENT,
      type: elementType,
      props: { navigator: {}, instance: {}, ...nextProps },
      key: null,
      ref: null,
    };
  }
  const element = { $$typeof: ELEMENT, type: wrapper, props, key: null, ref: null };
  const rendered = element.type(element.props);
  assert.equal(rendered.$$typeof, ELEMENT, "menu element keeps its React symbol");
  assert.equal(rendered.type, AppMenu, "menu component is not replaced with a subclass");
  assert.equal(element.type, wrapper);

  const instance = new rendered.type(rendered.props);
  const opened = instance.render();
  assert.equal(Object.defineProperty, nativeDefine, "defineProperty is restored after render");
  assert.equal(itemCount(opened), 1);
  assert.equal(opened.props.children.find((entry) => entry.key === MENU_KEY).appId, 42);
  const descriptor = Object.getOwnPropertyDescriptor(instance, "render");
  assert.equal(descriptor.configurable, false, "Steam still seals the instance render");
  instance.render();
  instance.render();
  assert.equal(itemCount(instance.render()), 1, "sealed re-renders stay at one entry");

  const switched = new AppMenu({ overview: { appid: 99 } });
  assert.equal(switched.render().props.children.find((entry) => entry.key === MENU_KEY).appId, 99);
  assert.equal(calls.at(-1), 99);

  unhook();
  assert.equal(itemCount(new AppMenu(props).render()), 0);
  assert.equal(Object.defineProperty, nativeDefine);
}

// --- injection errors and recursive render stay inside the hook ---
{
  const { AppMenu, props } = observedMenu(5);
  const unhook = hookAppMenuRender(AppMenu, {
    patchMenuItems() {
      throw new Error("patch failed");
    },
    extractAppId: () => 5,
  });
  const instance = new AppMenu(props);
  const before = errors.length;
  const result = instance.render();
  assert.equal(result.$$typeof, ELEMENT);
  assert.equal(itemCount(result), 0);
  assert.equal(
    errors.slice(before).some((line) => line.includes("context menu item injection failed")),
    true
  );
  unhook();
}

{
  let calls = 0;
  class RecursiveMenu {
    constructor(props) { this.props = props; }
    render() {
      calls += 1;
      if (calls === 1) this.render();
      return menuResult();
    }
    GetTargetApps() {}
    BuildManageSubmenu() {}
  }
  const unhook = hookAppMenuRender(RecursiveMenu, {
    patchMenuItems: installPatch(),
    extractAppId: () => 1,
  });
  const result = new RecursiveMenu({ overview: { appid: 1 } }).render();
  assert.equal(calls, 1, "recursive render does not re-enter Steam's render");
  assert.equal(itemCount(result), 1);
  unhook();
}

{
  class ExplodingMenu {
    render() { throw new Error("steam render failed"); }
    GetTargetApps() {}
    BuildManageSubmenu() {}
  }
  const nativeDefine = Object.defineProperty;
  const unhook = hookAppMenuRender(ExplodingMenu, {
    patchMenuItems() { throw new Error("should not run"); },
    extractAppId: () => 1,
  });
  assert.throws(() => new ExplodingMenu().render(), /steam render failed/);
  assert.equal(Object.defineProperty, nativeDefine);
  unhook();
}

// --- lookup prefers a structural match from either API ---
{
  class AppMenu {
    render() { return menuResult(); }
    GetTargetApps() {}
    BuildManageSubmenu() {}
  }
  class Manager {
    CreateContextMenuInstance() {}
    GetVisibleMenus() {}
  }
  assert.equal(resolveAppMenuComponent({ findVar: () => AppMenu }), AppMenu);
  assert.equal(
    resolveAppMenuComponent({ findModuleByExport: () => ({ Manager, AppMenu }) }),
    AppMenu
  );
  assert.equal(resolveAppMenuComponent({ findVar: () => Manager, findModuleByExport: () => AppMenu }), AppMenu);
}

console.error = originalError;
console.log("App menu hook regressions passed");
