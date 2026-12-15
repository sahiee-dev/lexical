/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {buildEditorFromExtensions} from '@lexical/extension';
import {domOverride, DOMRenderExtension} from '@lexical/html';
import {RichTextExtension} from '@lexical/rich-text';
import {
  $create,
  $createParagraphNode,
  $createTextNode,
  $getDocument,
  $getRoot,
  $setSlot,
  configExtension,
  ElementNode,
  getDOMSelection,
  type LexicalEditor,
  RootNode,
} from 'lexical';
import {describe, expect, onTestFinished, test} from 'vitest';

// The value of the root's `footnotes` slot: a shadow root, so a selection
// cannot straddle it and the main content.
class FootnotesNode extends ElementNode {
  $config() {
    return this.config('test_9733_footnotes', {extends: ElementNode});
  }
  createDOM(): HTMLElement {
    return document.createElement('section');
  }
  updateDOM(): boolean {
    return false;
  }
  isShadowRoot(): boolean {
    return true;
  }
}

function mountEditor(): {editor: LexicalEditor; rootElement: HTMLElement} {
  const rootElement = document.createElement('div');
  rootElement.contentEditable = 'true';
  document.body.append(rootElement);
  const editor = buildEditorFromExtensions({
    $initialEditorState: () => {
      $getRoot().append(
        $createParagraphNode().append($createTextNode('main text')),
      );
      $setSlot(
        $getRoot(),
        'footnotes',
        $create(FootnotesNode).append(
          $createParagraphNode().append($createTextNode('footnote text')),
        ),
      );
    },
    dependencies: [
      RichTextExtension,
      configExtension(DOMRenderExtension, {
        overrides: [
          // Reveal the root's slot below the content, as the footnotes of
          // dev-examples/mdast-editor are.
          domOverride([RootNode], {
            $getDOMSlot: (_node, dom, $next) => {
              const anchor = dom.querySelector<HTMLElement>(
                ':scope > .slot-anchor',
              );
              const slot = $next();
              return anchor === null ? slot : slot.withBefore(anchor);
            },
            $getSlotTargetElement: (_node, _slotName, hostDom) => {
              let anchor = hostDom.querySelector<HTMLElement>(
                ':scope > .slot-anchor',
              );
              if (anchor === null) {
                anchor = $getDocument().createElement('div');
                anchor.className = 'slot-anchor';
                hostDom.append(anchor);
              }
              return anchor;
            },
          }),
        ],
      }),
    ],
    name: '[9733-read-only-slot-selection]',
    nodes: [FootnotesNode],
  });
  editor.setRootElement(rootElement);
  onTestFinished(() => {
    editor.dispose();
    rootElement.remove();
  });
  return {editor, rootElement};
}

// Drain commits and the browser's asynchronous selectionchange events.
function settle(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 50));
}

function textNodeOf(rootElement: HTMLElement, text: string): Text {
  const walker = document.createTreeWalker(rootElement, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue === text) {
      return node as Text;
    }
  }
  throw new Error(`no text node "${text}"`);
}

// What a copy of the current selection puts on the clipboard.
function copyPlainText(rootElement: HTMLElement): string {
  const clipboardData = new DataTransfer();
  rootElement.dispatchEvent(
    new ClipboardEvent('copy', {
      bubbles: true,
      cancelable: true,
      clipboardData,
    }),
  );
  return clipboardData.getData('text/plain');
}

describe('Issue #9733: a selection across a root slot in a read-only editor', () => {
  // The browser's selection is what the user sees and what a copy outside
  // Lexical's handler takes, so it must be what Lexical's own copy takes too.
  test.each([
    {
      anchor: 'main text',
      copied: 'in text',
      focus: 'footnote text',
    },
    {
      anchor: 'footnote text',
      copied: 'fo',
      focus: 'main text',
    },
  ])(
    'a drag from "$anchor" to "$focus" stays in the frame it started in',
    async ({anchor, copied, focus}) => {
      const {editor, rootElement} = mountEditor();
      // What the app (or React's ContentEditable) does to go read-only.
      editor.setEditable(false);
      rootElement.contentEditable = 'false';
      await settle();
      const slot = rootElement.querySelector<HTMLElement>(
        '[data-lexical-slot="footnotes"]',
      )!;
      expect(slot.style.display).not.toBe('none');

      const anchorText = textNodeOf(rootElement, anchor);
      const focusText = textNodeOf(rootElement, focus);
      const domSelection = getDOMSelection(window)!;
      domSelection.setBaseAndExtent(anchorText, 2, focusText, 4);
      await settle();

      expect(domSelection.anchorNode).toBe(anchorText);
      expect(domSelection.anchorOffset).toBe(2);
      expect(slot.contains(domSelection.focusNode)).toBe(
        slot.contains(anchorText),
      );
      // The browser adds the line breaks of the blocks it ends past.
      expect(domSelection.toString().trim()).toBe(copied);
      expect(copyPlainText(rootElement)).toBe(copied);
    },
  );

  test('a selection inside one frame is left as the browser made it', async () => {
    const {editor, rootElement} = mountEditor();
    editor.setEditable(false);
    rootElement.contentEditable = 'false';
    await settle();
    const slotText = textNodeOf(rootElement, 'footnote text');
    const domSelection = getDOMSelection(window)!;
    domSelection.setBaseAndExtent(slotText, 9, slotText, 1);
    await settle();

    expect(domSelection.anchorNode).toBe(slotText);
    expect(domSelection.anchorOffset).toBe(9);
    expect(domSelection.focusNode).toBe(slotText);
    expect(domSelection.focusOffset).toBe(1);
    expect(copyPlainText(rootElement)).toBe('ootnote ');
  });

  test('correcting the selection does not move focus', async () => {
    const {editor, rootElement} = mountEditor();
    editor.setEditable(false);
    rootElement.contentEditable = 'false';
    const outside = document.createElement('button');
    document.body.append(outside);
    onTestFinished(() => outside.remove());
    await settle();
    outside.focus();
    const mainText = textNodeOf(rootElement, 'main text');
    const slotText = textNodeOf(rootElement, 'footnote text');
    getDOMSelection(window)!.setBaseAndExtent(mainText, 2, slotText, 4);
    await settle();

    expect(document.activeElement).toBe(outside);
    expect(getDOMSelection(window)!.toString().trim()).toBe('in text');
  });
});
