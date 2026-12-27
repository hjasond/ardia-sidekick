declare module "ardia/process"; declare module "ardia/tabs"; declare module "ardia/storage"; declare module "ardia/fs"; declare module "ardia/theme"; declare module "ardia/widgets"; declare module "ardia/clipboard"; declare module "ardia/chrome"; declare module "ardia/shortcuts"; declare module "ardia/cdp"; declare module "ardia/browser"; declare module "ardia/net"; declare module "ardia/secrets";
declare module "ardia/ui" { export type ViewContext<T> = { notify(): void; props?: T }; }
declare module "ardia/ui/jsx-runtime" { export const jsx: any, jsxs: any, Fragment: any; export namespace JSX { type Element = any; interface IntrinsicElements { [name: string]: any } interface ElementChildrenAttribute { children: {} } interface IntrinsicAttributes { key?: any } } }
declare class URL { constructor(url: string); protocol: string; username: string; password: string; origin: string; pathname: string; }
declare function setTimeout(job: () => void, ms?: number): any; declare function clearTimeout(id: any): void; declare function setInterval(job: () => void, ms?: number): any; declare function clearInterval(id: any): void;
declare function requestAnimationFrame(job: () => void): number;
declare const performance: { now(): number };
