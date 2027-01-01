# Airline Knowledge Assistant

A static GitHub Pages proof of concept for asking questions about an airline's public SOP, user guide, training material, and ticket-booking guide. MiniSearch finds relevant passages; Transformers.js runs the SmolLM2 135M instruction model in the visitor's browser to draft an answer from those passages.

## Add the airline documents

Put only the three approved airline knowledge documents under `public/knowledge/`: passenger policies, booking user guide, and FAQ. Supported formats are `.pdf`, `.txt`, and `.md`. For example:

```text
public/knowledge/
  passenger_policies.md
  booking_user_guide.md
  faq.md
```

You can organize those three files in subfolders. The build scans this folder and creates a manifest automatically; it refuses to build if more than three supported documents are present. Keep the held-out evaluation questions and any ZIP containing them outside this repository entirely—not in `public/knowledge/`, another repository folder, or a GitHub branch—so neither the test data nor its archive can enter the published site, retrieval index, or evaluation context. The supplied ZIP is kept in local session storage outside the repository; only its three intended reference documents are in `public/knowledge/`. Run evaluations against the held-out file separately from the deployed chatbot. Commit only the three approved documents, since everything in a GitHub Pages site can be downloaded by any visitor.

PDFs must contain extractable text; scanned/image-only PDFs need OCR before adding them. Plain-text and Markdown files should use UTF-8. Only PDF, TXT, and Markdown files are indexed.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

Run the focused checks and make a production build:

```sh
npm test
npm run typecheck
npm run build
npm run preview
```

## GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and deploys on pushes to `main` and can also be started manually. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.

The workflow builds the site with the repository's project-page base path. Knowledge documents in `public/knowledge/` are included in the public deployment.

## Model, device, and privacy notes

- The selected model is [`HuggingFaceTB/SmolLM2-135M-Instruct`](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct), demonstrated by its model card with Transformers.js. It is intentionally small, but is not suited to complex reasoning and can still make mistakes.
- The browser downloads model files from Hugging Face the first time a visitor asks a question; a network connection and browser storage are needed. The model's 4-bit ONNX file is about 182 MB, plus tokenizer/runtime files; downloads are generally cached by the browser/model runtime for later use.
- WebGPU is attempted when available. If it is unavailable or fails to initialize, the app tries CPU/WASM, which may be significantly slower and may not work on every device/browser. Model initialization is reused for later questions in the same page session.
- The model and retrieval run locally in the visitor's browser. There is no inference backend, server API key, or cloud inference service. The static site and model download endpoints still receive ordinary web requests.
- The app limits retrieved context and instructs the model to answer only from the loaded references. Source documents are shown with each answer; verify operationally important information against the original documents.

## Implementation

- Vite + TypeScript for the static site
- MiniSearch for local passage retrieval
- PDF.js for in-browser PDF text extraction
- Transformers.js + ONNX Runtime for browser-local text generation
- Vitest for focused retrieval and manifest tests
