/**
 * Where Monaco's `vs` folder lives.
 *
 * index.html loads Monaco's AMD loader from a CDN (…/min/vs/loader.min.js). The editor
 * itself must come from the same folder, so this reads the folder from the loader's
 * <script> tag. When the Library updates panel changes the loader's version in
 * index.html, the editor then follows the loader's version.
 */

// Used only when the page has no loader <script> tag to read the version from
export const FALLBACK_MONACO_VS_PATH = 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.44.0/min/vs';

/**
 * @param {Document} doc - The page to read the loader's <script> tag from
 * @returns {string} The `vs` folder URL, with no trailing slash
 */
export function getMonacoVsPath(doc = document) {
    const scripts = Array.from(doc.querySelectorAll('script[src]'));
    for (const script of scripts) {
        const match = script.src.match(/^(.*\/vs)\/loader(?:\.min)?\.js(?:[?#].*)?$/);
        if (match) return match[1];
    }
    return FALLBACK_MONACO_VS_PATH;
}
