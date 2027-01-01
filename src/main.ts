import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ModelUpdate } from './model';
import {
  chunkDocument,
  createKnowledgeIndex,
  findEvidence,
  type Evidence,
  type KnowledgeFile,
} from './retrieval';
import './style.css';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const baseUrl = new URL(import.meta.env.BASE_URL, window.location.origin);
const form = document.querySelector<HTMLFormElement>('#chat-form')!;
const input = document.querySelector<HTMLTextAreaElement>('#question')!;
const submitButton = document.querySelector<HTMLButtonElement>('#submit-button')!;
const messages = document.querySelector<HTMLDivElement>('#messages')!;
const statusMessage = document.querySelector<HTMLParagraphElement>('#status-message')!;
const modelMessage = document.querySelector<HTMLParagraphElement>('#model-message')!;
const documentList = document.querySelector<HTMLUListElement>('#document-list')!;

let knowledgeIndex = createKnowledgeIndex([]);
let ready = false;

function updateStatus(message: string, type: 'ready' | 'warning' | 'error' = 'ready'): void {
  statusMessage.textContent = message;
  statusMessage.dataset.state = type;
}

function updateModel(update: ModelUpdate): void {
  modelMessage.textContent = `${update.message} (SmolLM2 135M)`;
  modelMessage.dataset.state = update.status === 'error' ? 'error' : update.status;
}

async function readFile(file: KnowledgeFile): Promise<string> {
  const url = new URL(file.path, baseUrl);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${file.path}: HTTP ${response.status}`);
  }

  if (file.path.toLowerCase().endsWith('.pdf')) {
    const pdf = await getDocument({ data: await response.arrayBuffer() }).promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
    }
    await pdf.destroy();
    return pages.join('\n');
  }

  return response.text();
}

async function loadKnowledge(): Promise<void> {
  try {
    const response = await fetch(new URL('knowledge-manifest.json', baseUrl));
    if (!response.ok) throw new Error(`Knowledge manifest request failed (${response.status}).`);
    const files = (await response.json()) as KnowledgeFile[];
    const loaded = await Promise.all(
      files.map(async (file) => {
        try {
          return { file, text: await readFile(file), error: undefined };
        } catch (error) {
          return {
            file,
            text: '',
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );

    const chunks = loaded.flatMap(({ file, text }) => chunkDocument(file, text));
    knowledgeIndex = createKnowledgeIndex(chunks);
    ready = true;

    documentList.replaceChildren();
    for (const { file, error } of loaded) {
      const item = document.createElement('li');
      item.className = error ? 'document-item document-error' : 'document-item';
      item.textContent = error ? `${file.name} — couldn't load: ${error}` : file.name;
      documentList.append(item);
    }

    const failures = loaded.filter(({ error }) => error);
    const emptyFiles = loaded.filter(({ text, error }) => !text.trim() && !error);
    if (chunks.length === 0) {
      updateStatus(
        files.length === 0
          ? 'No reference documents found. Add the airline SOP, user guide, training, or ticket booking files to public/knowledge/.'
          : 'No readable text was found in the reference documents.',
        'warning',
      );
    } else {
      const failureText = failures.length ? ` ${failures.length} file(s) could not be loaded.` : '';
      const emptyText = emptyFiles.length ? ` ${emptyFiles.length} file(s) had no extractable text.` : '';
      updateStatus(`Indexed ${chunks.length} text sections from ${files.length} document(s).${failureText}${emptyText}`);
    }
    setBusy(false);
  } catch (error) {
    ready = false;
    updateStatus(
      error instanceof Error ? error.message : 'Could not load the airline knowledge index.',
      'error',
    );
    documentList.replaceChildren();
    const item = document.createElement('li');
    item.className = 'muted';
    item.textContent = 'Could not load the document list.';
    documentList.append(item);
  }
}

function renderMessage(
  role: 'user' | 'assistant',
  text: string,
  sources: Evidence[] = [],
): void {
  const article = document.createElement('article');
  article.className = `message message-${role}`;
  const label = document.createElement('p');
  label.className = 'message-label';
  label.textContent = role === 'user' ? 'YOU' : 'AIRLINE ASSISTANT';
  const body = document.createElement('p');
  body.className = 'message-body';
  body.textContent = text;
  article.append(label, body);

  if (role === 'assistant' && sources.length > 0) {
    const sourceHeading = document.createElement('p');
    sourceHeading.className = 'source-heading';
    sourceHeading.textContent = 'Reference documents';
    const list = document.createElement('ul');
    list.className = 'source-list';
    const uniqueSources = [...new Map(sources.map((source) => [source.path, source])).values()];
    for (const source of uniqueSources) {
      const item = document.createElement('li');
      item.textContent = `[${source.number}] ${source.name}`;
      list.append(item);
    }
    article.append(sourceHeading, list);
  }
  messages.append(article);
  article.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function setBusy(busy: boolean): void {
  input.disabled = busy || !ready;
  submitButton.disabled = busy || !ready;
  submitButton.textContent = busy ? 'Working…' : 'Ask question →';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const question = input.value.trim();
  if (!question || !ready) return;

  renderMessage('user', question);
  input.value = '';
  setBusy(true);

  try {
    const evidence = findEvidence(knowledgeIndex, question);
    if (evidence.length === 0) {
      renderMessage(
        'assistant',
        'I could not find a relevant passage in the loaded airline documents. Try different wording or check that the right SOP, guide, training, or booking document is available.',
      );
      return;
    }

    const { answerFromEvidence } = await import('./model');
    const answer = await answerFromEvidence(question, evidence, updateModel);
    updateModel({ status: 'ready', message: 'Model is ready for more questions.' });
    renderMessage('assistant', answer, evidence);
  } catch (error) {
    updateModel({
      status: 'error',
      message: error instanceof Error ? error.message : 'The model could not answer this question.',
    });
    renderMessage(
      'assistant',
      'I could not generate an answer. Check the browser compatibility and model status, then try again.',
    );
  } finally {
    setBusy(false);
    input.focus();
  }
});

setBusy(true);
void loadKnowledge();
