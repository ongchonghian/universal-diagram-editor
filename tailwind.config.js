/** @type {import('tailwindcss').Config} */
import typography from "@tailwindcss/typography";
export default {
  content: [
    "./index.html",
    "./js/**/*.{js,ts,jsx,tsx}",
    // Test files hold sample text, such as [https://], that Tailwind would read as class names
    "!./js/**/*.test.js",
  ],
  theme: {
    extend: {
      colors: {
        slate: { 850: '#1e293b', 900: '#0f172a' }
      },
      fontFamily: {
        mono: ['"Fira Code"', 'Monaco', 'Consolas', '"Liberation Mono"', '"Courier New"', 'monospace']
      }
    },
  },
  plugins: [typography],
}
