import type { SearchSuggestions } from "../pages/recherche.json";

/**
 * Recherche instantanée dans l'en-tête : suggestions dès 2 caractères, sans bibliothèque.
 * Sans JavaScript, le formulaire reste une recherche classique (Entrée -> /catalogue?q=…).
 */
const MIN_LENGTH = 2;
const DEBOUNCE_MS = 200;

export function setupLiveSearch(input: HTMLInputElement): void {
  const form = input.form;
  if (!form) return;

  const panel = document.createElement("div");
  panel.id = "search-suggestions";
  panel.setAttribute("role", "listbox");
  panel.hidden = true;
  panel.className =
    "absolute left-0 right-0 top-full z-20 mt-1 max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-white text-ink shadow-lg";
  form.append(panel);

  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", panel.id);
  input.setAttribute("aria-expanded", "false");
  input.autocomplete = "off";

  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let active = -1;

  const options = () => [...panel.querySelectorAll<HTMLAnchorElement>("[role=option]")];

  function open(show: boolean) {
    panel.hidden = !show;
    input.setAttribute("aria-expanded", String(show));
    if (!show) active = -1;
  }

  function highlight(index: number) {
    const list = options();
    active = list.length ? (index + list.length) % list.length : -1;
    list.forEach((el, i) => {
      el.setAttribute("aria-selected", String(i === active));
      el.classList.toggle("bg-surface", i === active);
      if (i === active) el.scrollIntoView({ block: "nearest" });
    });
  }

  function line(text: string, className: string) {
    const p = document.createElement("p");
    p.className = className;
    p.textContent = text;
    return p;
  }

  /** Construit la liste avec textContent uniquement (jamais d'HTML venant des données). */
  function render(data: SearchSuggestions, q: string) {
    panel.replaceChildren();
    active = -1;

    if (data.items.length === 0) {
      panel.append(line(`Aucun produit pour « ${q} ».`, "px-4 pt-3 text-sm font-medium"));
      panel.append(line("Appuyez sur Entrée pour nous le demander sur WhatsApp.", "px-4 pb-3 text-sm text-muted"));
      open(true);
      return;
    }
    if (data.approximate) panel.append(line("Produits les plus proches :", "px-4 pt-2 text-xs text-warn"));

    for (const item of data.items) {
      const a = document.createElement("a");
      a.href = item.url;
      a.setAttribute("role", "option");
      a.className = "flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0 hover:bg-surface";

      const thumb = document.createElement(item.image ? "img" : "div");
      thumb.className = "size-12 shrink-0 rounded-lg border border-line bg-white object-contain";
      if (item.image && thumb instanceof HTMLImageElement) {
        thumb.src = item.image;
        thumb.alt = "";
        thumb.width = 48;
        thumb.height = 48;
        thumb.loading = "lazy";
      }

      const text = document.createElement("div");
      text.className = "min-w-0 flex-1";
      text.append(line(item.name, "truncate text-sm font-medium"));
      const meta = line(item.price, "text-sm font-bold text-brand");
      if (item.badge) {
        const badge = document.createElement("span");
        badge.className = "ml-2 rounded-full border border-line px-1.5 py-px text-xs font-medium text-muted";
        badge.textContent = item.badge;
        meta.append(badge);
      }
      text.append(meta);
      a.append(thumb, text);
      panel.append(a);
    }

    const all = document.createElement("a");
    all.href = data.searchUrl;
    all.className = "block bg-surface px-4 py-2.5 text-center text-sm font-semibold text-brand";
    all.textContent = data.total > data.items.length ? `Voir les ${data.total} résultats` : "Voir les résultats";
    panel.append(all);
    open(true);
  }

  async function search(q: string) {
    controller?.abort();
    controller = new AbortController();
    try {
      const res = await fetch(`/recherche.json?q=${encodeURIComponent(q)}`, { signal: controller.signal });
      if (!res.ok) return;
      // Le texte a pu changer pendant la requête : on n'affiche que la réponse à jour.
      if (input.value.trim() === q) render((await res.json()) as SearchSuggestions, q);
    } catch {
      // Requête annulée (frappe suivante) ou réseau coupé : on garde la recherche classique.
    }
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < MIN_LENGTH) {
      controller?.abort();
      open(false);
      return;
    }
    timer = setTimeout(() => search(q), DEBOUNCE_MS);
  });

  input.addEventListener("keydown", (event) => {
    if (panel.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      highlight(active + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      options()[active]?.click();
    } else if (event.key === "Escape") {
      open(false);
    }
  });

  input.addEventListener("focus", () => {
    if (panel.childElementCount > 0 && input.value.trim().length >= MIN_LENGTH) open(true);
  });
  document.addEventListener("click", (event) => {
    if (!form.contains(event.target as Node)) open(false);
  });
}
