import tailwindcss from "@tailwindcss/vite"
export default {
  plugins: [tailwindcss()],
  resolve: {dedupe: ['three']},
  build: {
    rollupOptions: {
      input: ['index.html','analog.html'],
      output: {manualChunks(id){if(id.includes('/node_modules/three/'))return 'three-engine'}}
    }
  }
}
