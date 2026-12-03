# Adding a tool

1. **Create the folder** `src/tools/<tool-id>/` with an `index.js`:

   ```js
   import { html, render } from "../../core/dom.js";

   /** Called by the shell when the user opens #/tools/<tool-id>. */
   export async function mount(container, shell) {
     render(container, html`<section class="panel"><div class="panel-body">Hello</div></section>`);
     shell.setBand(null, []); // optional: change the green band (title, chips)
     return () => {
       /* unmount: remove listeners, release memory */
     };
   }
   ```

2. **Register it** in `src/shell/registry.js`:

   ```js
   { id: "<tool-id>", name: "Tool name", summary: "One sentence.", icon: "grid", load: () => import("../tools/<tool-id>/index.js") },
   ```

   The navigation, the "All tools" page and the route `#/tools/<tool-id>` appear automatically.

3. **Styles** (optional): add `assets/css/tools/<tool-id>.css`, link it in `index.html`, and prefix its classes with a short tool prefix (the Upgrade Validator uses `uv-`). Use the tokens in `assets/css/tokens.css` and the components in `assets/css/components.css` (`.panel`, `.btn`, `.tabs`, `table.data`, `.badge`, `.stamp`, `.alert`, `dialog.drawer`) before writing new ones.

4. **Reuse the core**: `src/core/xbk.js` + `model.js` to read backups, `excel.js` for branded Excel output, `icons.js` for icons.

5. **Test it**: add `test/<tool-id>.test.mjs` (Node's built-in test runner). Generate any input data in code; never commit real backups.

6. **Document it**: a section in `README.md` and an entry in `CHANGELOG.md`.

Run `npm run check` before opening a pull request.
