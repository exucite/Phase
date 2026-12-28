import tailwindcss from "@tailwindcss/vite"
export default {
  plugins: [tailwindcss()],
  build: { rollupOptions: { input: ['index.html','analog.html'] } }
}
