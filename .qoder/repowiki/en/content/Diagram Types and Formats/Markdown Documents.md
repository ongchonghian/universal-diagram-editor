# Markdown Documents

<cite>
**Referenced Files in This Document**
- [config.js](file://js/config.js)
- [notations.js](file://js/notations.js)
- [markdown/fences.js](file://js/markdown/fences.js)
- [markdown/format.js](file://js/markdown/format.js)
- [markdown/diagram-cache.js](file://js/markdown/diagram-cache.js)
- [markdown/templates.js](file://js/markdown/templates.js)
- [markdown/pipeline.js](file://js/markdown/pipeline.js)
- [markdown/frontmatter.js](file://js/markdown/frontmatter.js)
- [markdown/export-html.js](file://js/markdown/export-html.js)
- [services/archify.js](file://js/services/archify.js)
- [components/markdown/FrontmatterPanel.jsx](file://js/components/markdown/FrontmatterPanel.jsx)
- [components/markdown/MarkdownPreview.jsx](file://js/components/markdown/MarkdownPreview.jsx)
- [components/markdown/DiagramBlock.jsx](file://js/components/markdown/DiagramBlock.jsx)
- [components/markdown/MarkdownToolbar.jsx](file://js/components/markdown/MarkdownToolbar.jsx)
- [components/markdown/markdown.css](file://js/components/markdown/markdown.css)
- [CodeEditorView.jsx](file://js/components/editors/CodeEditorView.jsx)
- [MonacoWrapper.jsx](file://js/components/editors/MonacoWrapper.jsx)
- [services/diagram-tools/validate.js](file://js/services/diagram-tools/validate.js)
</cite>

## Introduction
Markdown is a notation in the **Documents** group. A Markdown document is text, and any fenced code block whose language names a diagram notation is drawn in place. For example, a block that starts with ` ```mermaid `, ` ```plantuml ` or ` ```archify ` appears as the diagram, not as code.

`DIAGRAM_TYPES.markdown` carries `isDocument: true`. Code that treats every notation as a diagram checks this flag:
- `RendererAdapter.render()` returns `skipped` for Markdown, because the Markdown preview draws the document.
- `getDesignSupport()` reports that Markdown has no Design view.
- The header hides the SVG and PNG buttons; each diagram in the preview has its own download button.

## Libraries
| Library | Purpose |
| --- | --- |
| `react-markdown` | Turns Markdown into React elements. |
| `remark-frontmatter` | Recognises YAML frontmatter, so the Markdown skips it and every later line keeps its real number. |
| `yaml` | Reads the frontmatter, keeping each YAML comment beside its value. |
| `rehype-raw`, `rehype-sanitize` | Turn HTML in the document, such as `<small>` or `<details>`, into elements, and remove anything unsafe. |
| `remark-gfm` | GitHub Markdown: tables, task lists, strikethrough, footnotes and autolinks. |
| `remark-github-blockquote-alert` | GitHub alerts such as `> [!NOTE]` and `> [!WARNING]`. |
| `remark-math`, `rehype-katex` | Maths in `$$…$$` and ` ```math ` blocks. A single `$` is not maths, so prices stay as text. |
| `rehype-slug` | Heading ids, for links within the document and the outline. |
| `rehype-highlight` | Highlighting for ordinary code blocks. Diagram languages are excluded. |
| `@tailwindcss/typography` | The `prose` base styles, tuned in `markdown.css`. |

We chose these over Streamdown, which renders Mermaid but needs Tailwind 4 and shadcn styles, and over complete editors such as Vditor. Neither option would use the app's own renderer or Kroki address.

## How a diagram block is drawn
1. `MarkdownPreview` overrides the `pre` element. `diagramForFence()` in `fences.js` maps the block's language to a renderer type. For example, `dot` maps to `graphviz` and `c4` maps to `c4plantuml`. Kroki-only languages such as `d2`, `dbml` and `structurizr` pass straight to Kroki. `archify`, and the Archify diagram kinds such as `lifecycle`, map to the `archify` type.
2. `DiagramBlock` asks `diagram-cache.js` for the drawing. The cache calls `rendererAdapter.render()`, so Mermaid draws in the browser, Archify goes to the editor's own server, and other languages go to the configured Kroki server. Finished drawings are kept in a cache of up to 80 entries. Remounting a block, or typing elsewhere in the document, then never sends an unchanged diagram to the server again. Network failures are not cached, and neither is a missing Archify renderer.
3. While the writer types inside a block, the old drawing stays on screen, dimmed. The block redraws 350 ms after the last change.
4. When drawing fails, the block shows the error, the source and **Go to line N**. N is the error's line in the whole document: the fence line plus the error's line inside the diagram.

`RendererAdapter` gives each Mermaid render a unique id, using a counter, so several diagrams can draw in the same millisecond.

## Archify blocks
A ` ```archify ` block holds one Archify JSON document, the same code as the Archify notation (see Specialized Diagram Formats). A block can also be named after its diagram kind: ` ```architecture `, ` ```workflow `, ` ```sequence `, ` ```dataflow `, ` ```lifecycle `, ` ```timeline ` or ` ```waterfall `. The renderer reads the kind from the code's `diagram_type`, so the name only sets the block's label. ERD, class and tree diagrams use ` ```archify `, because ` ```erd ` is Kroki's ERD and "class" and "tree" are common code languages. Archify returns a whole viewer page instead of an SVG, so the block differs from the others in five ways:
- The cache keeps the page as `html`, and a drawing with `html` counts as a success.
- `DiagramBlock` shows the page in a frame with `sandbox="allow-scripts allow-downloads"`, the same sandbox as `PreviewPanel`. The sandbox never includes `allow-same-origin`, so the viewer's script cannot read the editor's stored data. The frame is 560 px tall in the document and fills the window in **Open larger**. An Archify page shrinks its diagram to fit down to about 760 px wide, then cuts off the right side. So in a box narrower than `MIN_PAGE_WIDTH` (800 px), `PageFrame` draws the page 800 px wide and scales it down to the box's width. In the document it shortens the box by the same factor, so a narrow pane shows the whole diagram, only smaller; in **Open larger** the page fills the window's height.
- The download button saves the page as an `.html` file instead of an `.svg` file.
- **Export as HTML** (`export-html.js`) keeps the frame and its page, with the same sandbox. The exported page has no scripts of its own; the viewer's script runs only inside the frame.
- When a drawn Archify diagram has layout problems (see Specialized Diagram Formats), the cache keeps them as `warnings`. The problems come from Archify's stricter layout check, when it rejects the layout and the standard check draws the diagram, or from the editor's own check for Dataflow connectors that overlap beside a box they share. `DiagramBlock` then shows a closed `details` note, `md-diagram-warnings`, under the diagram: the number of problems, a hint from `layoutWarningsHint()` that says which check found them, then each problem's plain title from `layoutProblemTitle()`, its code and its message. The note sits under the diagram because the block's floating tool bar covers the top of the block. An exported document leaves the note out.

- For a Dataflow block with layout problems, the note offers **Fix layout**, as the code view's warning bar does (see Specialized Diagram Formats). The note shows the button only when the document is unlocked, because the preview then has `onReplaceDiagramCode` from `CodeEditorView`. The proposal lists the moves under the note, with **Apply** and **Dismiss**. **Apply** calls `replaceFencedCode()` in `js/markdown/fences.js`, which replaces only that block's code, keeps the opening fence's indent on each line, and writes the change as one undo step. The block must still hold the code that the search started from; when it doesn't, the document stays as it is and the note asks the writer to search again. An exported document leaves the proposal out, like the note.

The editor's server draws Archify, so a static build without that server shows the message from `ARCHIFY_UNAVAILABLE_MESSAGE` in place of the diagram. Starting the editor with `npm run dev` draws the block on the next try.

## Frontmatter
A document may start with YAML frontmatter: a line of three dashes on line 1, the fields, and a closing line of three dashes. `remark-frontmatter` takes the block out of the Markdown, so it is not drawn as a divider and a heading, and the line numbers of the rest of the document stay true.

`FrontmatterPanel` draws the fields above the document, in a **Properties** panel that starts closed. Its summary line gives the number of fields.
- A list of short values appears as tags.
- A nested map appears as indented rows.
- A web address becomes a link. When the address has a YAML comment, such as `- https://… # Fetch API design`, the comment becomes the link's text.
- Any other YAML comment appears as a note under its value.
- When the YAML is invalid, the panel shows the parser's message and the raw text.

`findFrontmatter()` in `frontmatter.js` follows the same rule as `remark-frontmatter`, so the panel and the Markdown agree on where the block ends.

## HTML in a document
HTML tags in a document are rendered, as on GitHub. For example, `<small>`, `<details>`, `<kbd>`, `<mark>` and `<sup>` work. `pipeline.js` builds the plugin list:
1. `rehype-raw` turns the HTML into elements.
2. `rehype-sanitize` applies `HTML_SCHEMA`: GitHub's own rules, plus a few formatting tags and the classes and icons that the Markdown plugins produce. Scripts, styles, event handlers such as `onerror`, and `javascript:` links are removed. HTML comments are hidden.
3. The trusted plugins then add headings' ids, maths, highlighting and source lines.

The sanitiser prefixes every id from the document with `user-content-`. A document therefore cannot create an element whose id matches one the app relies on, such as `monaco`. `findAnchorTarget()` tries both forms of an id, so a link such as `#evidence` still finds its target.

## Source lines
The `rehypeSourceLines` plugin in `MarkdownPreview.jsx` copies each block's first source line into a `data-line` attribute. Three features use it:
- **Double-click** any part of the preview to move the editor's cursor to the text behind it.
- **Scroll sync:** in the Split layout, the preview follows as the writer scrolls the editor. The code is `syncPreviewToEditor` in `CodeEditorView.jsx`, which blends the position between two neighbouring blocks.
- **Task boxes:** ticking a box in the preview runs `toggleTaskAt()` through the editor, so Ctrl+Z (Cmd+Z on a Mac) undoes the tick.

## Editing
`MarkdownToolbar` runs commands from `format.js`: headings, bold, italic, strikethrough, inline code, links, lists, task lists, quotes, tables, code blocks, divider lines and diagram blocks. Each command takes `{ value, start, end }` and returns the same shape. `MonacoWrapper.transform()` applies the result as one undo step and sets the new selection. The commands are pure functions, so `markdown.test.js` tests them without Monaco.

The **Diagram** menu inserts a starter block from `DIAGRAMS` in `MarkdownToolbar.jsx`: Mermaid, PlantUML, GraphViz, D2 and Vega-Lite, then one starter for each of Archify's ten kinds under an **Archify** heading. Each starter selects one name after inserting, so the writer can type over it. The Archify starters live in `js/markdown/archify-starters.js`; `archifyBlock()` writes each as a ` ```archify ` block with the selection markers inside the JSON title, so the code stays valid. Each starter sets `meta.feedback_links` to `false`, so its page leaves out Archify's name panel wherever it is drawn; the editor's server turns the panel off for every diagram in any case (see Specialized Diagram Formats). `archify-blocks.test.js` checks that every block parses, and `server/archify-render.test.js` draws every starter with Archify when Archify is installed. Menu items with the same `group` share a heading (`menuGroups()`), and a menu taller than the window scrolls.

The keyboard shortcuts are Cmd/Ctrl+B, I, K and E, and Cmd/Ctrl+Shift+X. The toolbar registers them as Monaco actions with the precondition `editorLangId == markdown`, so the other notations keep Monaco's own keys.

For Markdown, Monaco wraps lines and hides the minimap. The `options` prop on `MonacoWrapper` sets this.

## Layouts
The toolbar's switch offers three layouts. The choice is kept in `localStorage` under `universal_markdown_layout`.
- **Write:** the editor alone.
- **Split:** the editor and the document side by side, with scroll sync.
- **Read:** the document alone. On screens 1280 px and wider, an outline of the H2 and H3 headings sits beside the text and marks the section the reader is in.

The Monaco editor stays mounted in every layout, so its undo history survives a switch.

## Validation
`validateDiagram(code, 'markdown')` checks each diagram block with the validator for its notation. A fault comes back with its line in the whole document. When the Archify renderer is not running, an ` ```archify ` block counts as unverified, not invalid. The **Fix with Smith** button and Smith's tools can therefore repair a broken diagram inside a document.

## Performance
The preview is loaded on demand. `MarkdownPreview` is about 122 KB gzipped, and the app downloads it the first time someone opens a Markdown document. Two parsers load only when a document needs them:
- `rehype-raw`, about 48 KB gzipped, loads the first time the document holds an HTML tag. Until it arrives, which takes a moment, the HTML is left out.
- `FrontmatterPanel` and the `yaml` parser, about 32 KB gzipped, load when line 1 opens a frontmatter block. The preview renders from `useDeferredValue`, so typing stays responsive in long documents.
