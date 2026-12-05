(function () {
  "use strict";

  const STYLE_TEXT = `
    .lucky-puzzle {
      --lp-ink: #171714;
      --lp-paper: #f4eddd;
      --lp-coral: #ed594b;
      --lp-blue: #2857d8;
      color: var(--lp-ink);
      font: 700 1rem/1.4 "Avenir Next", Avenir, "Segoe UI", sans-serif;
      max-width: 760px;
      margin: 0 auto;
    }
    .lucky-puzzle * { box-sizing: border-box; }
    .lucky-puzzle h2 { margin: 0 0 .35rem; font-size: clamp(1.35rem, 4vw, 2rem); line-height: 1.1; }
    .lucky-puzzle p { margin: 0 0 1rem; }
    .lucky-puzzle .lp-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: clamp(.35rem, 1.5vw, .7rem);
    }
    .lucky-puzzle .lp-tile {
      display: grid;
      align-content: center;
      justify-items: center;
      gap: .35rem;
      min-width: 0;
      min-height: clamp(88px, 16vw, 132px);
      padding: .55rem .3rem;
      border: 2px solid var(--lp-ink);
      border-radius: 6px;
      color: var(--lp-ink);
      background: #fffaf0;
      box-shadow: 3px 3px 0 var(--lp-ink);
      cursor: pointer;
      font: inherit;
      text-align: center;
      touch-action: manipulation;
      transition: transform 120ms ease, box-shadow 120ms ease, background-color 120ms ease;
    }
    .lucky-puzzle .lp-tile:hover { transform: translate(-1px, -1px); box-shadow: 4px 4px 0 var(--lp-ink); }
    .lucky-puzzle .lp-tile:focus-visible { outline: 4px solid var(--lp-blue); outline-offset: 3px; }
    .lucky-puzzle .lp-tile[aria-pressed="true"] { border-color: var(--lp-blue); background: #e9efff; box-shadow: 3px 3px 0 var(--lp-blue); }
    .lucky-puzzle .lp-tile.lp-wildcard { border-color: #9a6a00; background: #fff1bd; }
    .lucky-puzzle .lp-tile.lp-wildcard[aria-pressed="true"] { border-color: var(--lp-blue); background: #e9efff; }
    .lucky-puzzle .lp-tile.lp-solved { border-color: #18764b; background: #e5f5e9; box-shadow: 3px 3px 0 #18764b; }
    .lucky-puzzle .lp-tile.lp-decoy { border-style: dashed; color: #56544e; background: transparent; box-shadow: none; }
    .lucky-puzzle .lp-tile:disabled { cursor: default; }
    .lucky-puzzle .lp-image { display: block; width: clamp(36px, 8vw, 58px); height: clamp(36px, 8vw, 58px); object-fit: contain; }
    .lucky-puzzle .lp-kodee { width: clamp(40px, 9vw, 64px); height: clamp(40px, 9vw, 64px); object-fit: contain; }
    .lucky-puzzle .lp-fallback { display: grid; width: 52px; height: 52px; place-items: center; border: 2px solid currentColor; border-radius: 50%; color: var(--lp-coral); font-size: 1.25rem; font-weight: 1000; }
    .lucky-puzzle .lp-name { overflow-wrap: anywhere; font-size: clamp(.62rem, 1.6vw, .82rem); font-weight: 900; line-height: 1.15; }
    .lucky-puzzle .lp-status { min-height: 1.5em; margin: .85rem 0 0; font-weight: 800; }
    @media (max-width: 420px) {
      .lucky-puzzle .lp-grid { gap: .3rem; }
      .lucky-puzzle .lp-tile { min-height: 82px; padding: .4rem .15rem; box-shadow: 2px 2px 0 var(--lp-ink); }
      .lucky-puzzle .lp-name { font-size: .58rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .lucky-puzzle .lp-tile { transition: none; }
    }
  `;

  function mount(root, products, mascotUrl, onSolved) {
    if (!root || typeof root.appendChild !== "function") {
      throw new TypeError("LuckyPuzzle.mount requires a DOM root element.");
    }

    const validProducts = (Array.isArray(products) ? products : []).filter((product) =>
      product && typeof product.name === "string" && product.name.trim() &&
      typeof product.src === "string" && product.src.trim()
    );
    const uniqueProducts = validProducts.filter((product, index, list) =>
      list.findIndex((item) => item.name.toLowerCase() === product.name.toLowerCase()) === index
    );
    const targetProduct = uniqueProducts[0] || { name: "JetBrains", src: "" };
    const fillerProducts = uniqueProducts;
    const tiles = [];
    const priorProducts = [];
    let fillerCursor = 0;

    for (let index = 0; index < 15; index += 1) {
      if (index === 7) {
        tiles.push({ isWildcard: true });
        priorProducts.push(null);
        continue;
      }

      if (index === 6 || index === 8) {
        tiles.push({ product: targetProduct });
        priorProducts.push(targetProduct.name);
        continue;
      }

      if (uniqueProducts.length < 2) {
        tiles.push({ isDecoy: true });
        priorProducts.push(null);
        continue;
      }

      const choices = (index === 5 || index === 9) && uniqueProducts.length > 1
        ? fillerProducts.filter((candidate) => candidate !== targetProduct)
        : fillerProducts;
      let product = choices[fillerCursor % choices.length];
      for (let attempt = 0; attempt < choices.length; attempt += 1) {
        const candidate = choices[(fillerCursor + attempt) % choices.length];
        const last = priorProducts[priorProducts.length - 1];
        const beforeLast = priorProducts[priorProducts.length - 2];
        if (!(index % 5 >= 2 && last === candidate.name && beforeLast === candidate.name)) {
          product = candidate;
          fillerCursor += attempt;
          break;
        }
      }
      fillerCursor += 1;
      tiles.push({ product });
      priorProducts.push(product.name);
    }

    const container = document.createElement("section");
    container.className = "lucky-puzzle";

    const style = document.createElement("style");
    style.textContent = STYLE_TEXT;
    container.appendChild(style);

    const heading = document.createElement("h2");
    heading.textContent = "Find the Kodee wildcard trio";
    container.appendChild(heading);

    const instructions = document.createElement("p");
    instructions.textContent = "Select three tiles in one horizontal row. Kodee can stand in for any JetBrains product.";
    container.appendChild(instructions);

    const grid = document.createElement("div");
    grid.className = "lp-grid";
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", "Puzzle board, 3 rows by 5 columns");
    container.appendChild(grid);

    const status = document.createElement("p");
    status.className = "lp-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.textContent = "Look for a matching product on either side of Kodee.";
    container.appendChild(status);

    const buttons = [];
    tiles.forEach((tile, index) => {
      const row = Math.floor(index / 5) + 1;
      const column = (index % 5) + 1;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "lp-tile";
      button.dataset.tileIndex = String(index);
      button.setAttribute("aria-pressed", "false");

      if (tile.isWildcard) {
        button.classList.add("lp-wildcard");
        button.setAttribute("aria-label", `Row ${row}, column ${column}: Kodee wildcard`);
        if (typeof mascotUrl === "string" && mascotUrl.trim()) {
          const image = document.createElement("img");
          image.className = "lp-kodee";
          image.src = mascotUrl;
          image.alt = "";
          image.draggable = false;
          button.appendChild(image);
        } else {
          const fallback = document.createElement("span");
          fallback.className = "lp-fallback";
          fallback.setAttribute("aria-hidden", "true");
          fallback.textContent = "✦";
          button.appendChild(fallback);
        }

        const name = document.createElement("span");
        name.className = "lp-name";
        name.textContent = "Kodee · Wildcard";
        button.appendChild(name);
      } else if (tile.isDecoy) {
        button.classList.add("lp-decoy");
        button.setAttribute("aria-label", `Row ${row}, column ${column}: unmatched decoy tile`);

        const mark = document.createElement("span");
        mark.className = "lp-fallback";
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = "·";
        button.appendChild(mark);

        const name = document.createElement("span");
        name.className = "lp-name";
        name.textContent = "No match";
        button.appendChild(name);
      } else {
        button.setAttribute("aria-label", `Row ${row}, column ${column}: ${tile.product.name}`);
        if (tile.product.src) {
          const image = document.createElement("img");
          image.className = "lp-image";
          image.src = tile.product.src;
          image.alt = "";
          image.draggable = false;
          button.appendChild(image);
        }

        const name = document.createElement("span");
        name.className = "lp-name";
        name.textContent = tile.product.name;
        button.appendChild(name);
      }

      buttons.push(button);
      grid.appendChild(button);
    });

    const selected = new Set();
    const targetIndices = [6, 7, 8];
    let solved = false;

    function handleGridClick(event) {
      const button = event.target.closest("button[data-tile-index]");
      if (!button || !grid.contains(button) || solved) return;

      const index = Number(button.dataset.tileIndex);
      if (selected.has(index)) {
        selected.delete(index);
        button.setAttribute("aria-pressed", "false");
        button.classList.remove("lp-solved");
        status.textContent = selected.size ? `${selected.size} of 3 tiles selected.` : "Look for a matching product on either side of Kodee.";
        return;
      }

      if (selected.size === 3) {
        status.textContent = "Deselect one tile before choosing another.";
        return;
      }

      selected.add(index);
      button.setAttribute("aria-pressed", "true");
      if (selected.size < 3) {
        status.textContent = `${selected.size} of 3 tiles selected.`;
        return;
      }

      const isCorrect = targetIndices.every((targetIndex) => selected.has(targetIndex));
      if (!isCorrect) {
        status.textContent = "Not quite. Deselect a tile and try another trio.";
        return;
      }

      solved = true;
      targetIndices.forEach((targetIndex) => buttons[targetIndex].classList.add("lp-solved"));
      buttons.forEach((tileButton) => { tileButton.disabled = true; });
      status.textContent = "Solved — nice work! This optional puzzle is complete.";
      if (typeof onSolved === "function") onSolved();
    }

    grid.addEventListener("click", handleGridClick);
    root.appendChild(container);

    return function cleanup() {
      grid.removeEventListener("click", handleGridClick);
      container.remove();
    };
  }

  globalThis.LuckyPuzzle = { mount };
})();