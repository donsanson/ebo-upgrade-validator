// Binding Studio: tool entry point used by the shell (see src/shell/registry.js).
import { createView } from "./view.js";

/**
 * @param {HTMLElement} container the shell's main area
 * @param {{setBand: Function, version: string, user?: {name: string}}} shell
 * @returns {() => void} unmount
 */
export async function mount(container, shell) {
  const view = createView(container, shell);
  return () => view.destroy();
}
