import { getItemDef, type ItemDefinition } from '../data/ItemRegistry';
import { hexToPacked } from './palettes';
import { PixelBuffer } from './PixelCanvas';

const canvasCache = new Map<string, HTMLCanvasElement>();
const iconCache = new Map<string, string>();

function makeIconCanvas(draw: (b: PixelBuffer) => void, outlineHex = '#1b1410'): HTMLCanvasElement {
  const b = new PixelBuffer(16, 16);
  draw(b);
  b.addOutline(hexToPacked(outlineHex));
  return b.toCanvas(2);
}

/**
 * Generates & caches crisp 32x32 (16x16 art-px @ 2x nearest-neighbor) pixel-art canvases
 * for every item in ItemRegistry (shared by UI icons and ground drop sprites).
 */
export function buildItemIconCanvas(itemId: string): HTMLCanvasElement {
  const cached = canvasCache.get(itemId);
  if (cached) return cached;

  let canvas: HTMLCanvasElement;
  const makeIcon = makeIconCanvas;
  switch (itemId) {
    case 'wood':
      canvas = makeIcon((b) => {
        b.fillRect(3, 5, 10, 6, hexToPacked('#7d4c30'));
        b.fillRect(3, 5, 10, 2, hexToPacked('#a86f46'));
        b.fillRect(3, 9, 10, 2, hexToPacked('#522f1d'));
        b.fillRect(2, 6, 3, 4, hexToPacked('#cf9863'));
        b.setHex(3, 7, '#8f5d38');
        b.setHex(8, 7, '#522f1d');
        b.setHex(11, 8, '#522f1d');
      });
      break;
    case 'plank':
      canvas = makeIcon((b) => {
        b.fillRect(2, 4, 12, 3, hexToPacked('#d49a5d'));
        b.fillRect(2, 4, 12, 1, hexToPacked('#ecc082'));
        b.fillRect(2, 6, 12, 1, hexToPacked('#9e693a'));
        b.fillRect(2, 9, 12, 3, hexToPacked('#c4884c'));
        b.fillRect(2, 9, 12, 1, hexToPacked('#e3b171'));
        b.fillRect(2, 11, 12, 1, hexToPacked('#8c5a30'));
      });
      break;
    case 'branch':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(3, 12, 12, 4, 1.3, 0.8, hexToPacked('#4f2e1d'), hexToPacked('#7e4f31'), hexToPacked('#a86e47'));
        b.drawTaperedBranch(7, 8, 5, 4, 0.8, 0.5, hexToPacked('#4f2e1d'), hexToPacked('#7e4f31'), hexToPacked('#a86e47'));
        b.drawTaperedBranch(9, 7, 12, 9, 0.7, 0.4, hexToPacked('#4f2e1d'), hexToPacked('#7e4f31'), hexToPacked('#a86e47'));
      });
      break;
    case 'stone':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 9, 5.2, 4.0, hexToPacked('#8f90a6'));
        b.fillEllipse(6.8, 7.6, 3.2, 2.2, hexToPacked('#bebfd1'));
        b.fillEllipse(10, 10.5, 2.8, 1.8, hexToPacked('#66677d'));
      }, '#222436');
      break;
    case 'stone_brick':
      canvas = makeIcon((b) => {
        b.fillRect(2, 5, 12, 7, hexToPacked('#9da2b5'));
        b.fillRect(2, 5, 12, 2, hexToPacked('#cfd3e0'));
        b.fillRect(2, 10, 12, 2, hexToPacked('#6c7185'));
        b.fillRect(2, 8, 12, 1, hexToPacked('#6c7185'));
        b.fillRect(7, 5, 1, 3, hexToPacked('#6c7185'));
        b.fillRect(10, 9, 1, 3, hexToPacked('#6c7185'));
      }, '#222533');
      break;
    case 'fiber':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(5, 13, 4, 3, 0.9, 0.5, hexToPacked('#2f6e33'), hexToPacked('#53ab4b'), hexToPacked('#8de065'));
        b.drawTaperedBranch(8, 13, 8, 2, 1.0, 0.5, hexToPacked('#2f6e33'), hexToPacked('#53ab4b'), hexToPacked('#8de065'));
        b.drawTaperedBranch(11, 13, 12, 4, 0.9, 0.5, hexToPacked('#2f6e33'), hexToPacked('#53ab4b'), hexToPacked('#8de065'));
        b.fillRect(4, 9, 8, 2, hexToPacked('#c7a052'));
      }, '#18331e');
      break;
    case 'sand':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10, 5.5, 3.4, hexToPacked('#deb868'));
        b.fillEllipse(7.5, 8.2, 3.6, 2.4, hexToPacked('#f2db99'));
        b.setHex(10, 10, '#b58d43');
        b.setHex(5, 11, '#b58d43');
        b.setHex(7, 7, '#fcf0c7');
      }, '#453016');
      break;
    case 'herb':
      canvas = makeIcon((b) => {
        b.fillRect(7, 6, 2, 7, hexToPacked('#2d7545'));
        b.fillEllipse(5, 7, 2.6, 1.8, hexToPacked('#54c278'));
        b.fillEllipse(11, 7, 2.6, 1.8, hexToPacked('#3ca360'));
        b.fillEllipse(8, 4.5, 2.2, 2.0, hexToPacked('#7ce396'));
        b.setHex(5, 4, '#f5e16e');
        b.setHex(11, 4, '#f5e16e');
      }, '#143322');
      break;
    case 'coal':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 8.8, 4.8, 4.2, hexToPacked('#343842'));
        b.fillEllipse(6.5, 7.2, 2.2, 1.6, hexToPacked('#5c6373'));
        b.setHex(6, 6, '#7b8496');
        b.fillRect(8, 10, 3, 2, hexToPacked('#1f2229'));
      }, '#0d0e12');
      break;
    case 'charcoal':
      canvas = makeIcon((b) => {
        b.fillRect(3, 5, 10, 6, hexToPacked('#3d3d45'));
        b.fillRect(3, 5, 10, 2, hexToPacked('#666673'));
        b.fillRect(3, 9, 10, 2, hexToPacked('#242429'));
        b.setHex(6, 6, '#878796');
        b.setHex(10, 8, '#1f1f24');
      }, '#0f0f12');
      break;
    case 'berry':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 4.5, 3.2, 1.6, hexToPacked('#46a847'));
        b.fillEllipse(6, 9, 2.5, 2.5, hexToPacked('#c92a35'));
        b.fillEllipse(10, 9.5, 2.5, 2.5, hexToPacked('#d93843'));
        b.fillEllipse(8, 11, 2.3, 2.2, hexToPacked('#a81f29'));
        b.setHex(5, 8, '#ff7d82');
        b.setHex(9, 8, '#ff7d82');
      }, '#2b1218');
      break;
    case 'apple':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 9, 4.6, 4.2, hexToPacked('#d63631'));
        b.fillEllipse(6.5, 7.6, 2.2, 2.0, hexToPacked('#f26657'));
        b.setHex(6, 7, '#ffada3');
        b.fillRect(8, 3, 1, 3, hexToPacked('#6e4426'));
        b.fillRect(9, 3, 3, 2, hexToPacked('#5bc24e'));
      }, '#331212');
      break;
    case 'carrot':
      canvas = makeIcon((b) => {
        b.fillRect(10, 2, 3, 3, hexToPacked('#4eb84b'));
        b.fillRect(11, 4, 2, 2, hexToPacked('#358a3b'));
        b.drawTaperedBranch(10, 5, 4, 12, 2.6, 0.7, hexToPacked('#ba571a'), hexToPacked('#eb7d28'), hexToPacked('#f7a74d'));
      }, '#361b0e');
      break;
    case 'potato':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 8.6, 4.8, 3.6, hexToPacked('#c79b5c'));
        b.fillEllipse(6.8, 7.3, 2.8, 1.8, hexToPacked('#e3bc7f'));
        b.setHex(6, 9, '#8c6638');
        b.setHex(10, 8, '#8c6638');
        b.setHex(9, 11, '#8c6638');
      }, '#332211');
      break;
    case 'mushroom':
      canvas = makeIcon((b) => {
        b.fillRect(6, 8, 4, 5, hexToPacked('#ede3ce'));
        b.fillRect(9, 8, 1, 5, hexToPacked('#c4b497'));
        b.fillEllipse(8, 6.8, 5.2, 3.4, hexToPacked('#cc463b'));
        b.setHex(6, 5, '#fff5e6');
        b.setHex(10, 6, '#fff5e6');
        b.setHex(8, 4, '#fff5e6');
      }, '#301614');
      break;
    case 'banana':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(4, 11, 9, 9, 1.8, 2.2, hexToPacked('#c99422'), hexToPacked('#f2c844'), hexToPacked('#ffea85'));
        b.drawTaperedBranch(9, 9, 12, 4, 2.1, 1.0, hexToPacked('#c99422'), hexToPacked('#f2c844'), hexToPacked('#ffea85'));
        b.setHex(12, 3, '#6e4726');
        b.setHex(3, 11, '#8c6122');
      }, '#33220d');
      break;
    case 'coconut':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 8.5, 4.8, 4.6, hexToPacked('#734b2e'));
        b.fillEllipse(6.8, 7.2, 2.6, 2.4, hexToPacked('#9c6a44'));
        b.fillEllipse(9.6, 10.2, 2.4, 2.0, hexToPacked('#4f311c'));
        b.setHex(6, 6, '#331d10');
        b.setHex(8, 5, '#331d10');
        b.setHex(8, 7, '#331d10');
      }, '#24130a');
      break;
    case 'tomato':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 9, 4.8, 4.0, hexToPacked('#d9342b'));
        b.fillEllipse(6.5, 7.6, 2.2, 1.8, hexToPacked('#f56858'));
        b.setHex(6, 7, '#ffb0a3');
        b.fillRect(6, 4, 4, 2, hexToPacked('#44a644'));
        b.setHex(8, 3, '#6dd15a');
      }, '#2e1010');
      break;
    case 'cabbage':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 8.8, 5.2, 4.6, hexToPacked('#3b8c3f'));
        b.fillEllipse(8, 8.2, 4.0, 3.6, hexToPacked('#66bf52'));
        b.fillEllipse(7.2, 7.4, 2.6, 2.2, hexToPacked('#9be675'));
        b.setHex(6, 6, '#cbf7a8');
        b.fillRect(5, 10, 6, 1, hexToPacked('#2b6b31'));
      }, '#152e1a');
      break;
    case 'corn':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(5, 11, 11, 4, 2.4, 1.7, hexToPacked('#c7921e'), hexToPacked('#f2c844'), hexToPacked('#ffe878'));
        b.setHex(7, 8, '#d9a429');
        b.setHex(9, 6, '#d9a429');
        b.drawTaperedBranch(4, 12, 6, 7, 1.2, 0.6, hexToPacked('#2d7534'), hexToPacked('#4eb349'), hexToPacked('#7ce067'));
        b.drawTaperedBranch(5, 12, 10, 10, 1.2, 0.6, hexToPacked('#2d7534'), hexToPacked('#4eb349'), hexToPacked('#7ce067'));
      }, '#242912');
      break;
    case 'onion':
      canvas = makeIcon((b) => {
        b.fillRect(7, 3, 2, 3, hexToPacked('#63bd51'));
        b.fillEllipse(8, 9.2, 4.4, 4.2, hexToPacked('#a85985'));
        b.fillEllipse(7, 8.0, 2.4, 2.5, hexToPacked('#cf7ca9'));
        b.setHex(6, 7, '#f2b1d4');
        b.fillRect(7, 13, 2, 1, hexToPacked('#b59065'));
      }, '#2e1624');
      break;
    case 'berry_mix':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10, 5.0, 3.0, hexToPacked('#8c5937'));
        b.fillEllipse(8, 8.2, 4.4, 2.4, hexToPacked('#c9345d'));
        b.setHex(6, 7, '#ff7da0');
        b.setHex(9, 7, '#64cf59');
        b.setHex(10, 8, '#f0434c');
      });
      break;
    case 'fruit_salad':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10.4, 5.4, 2.8, hexToPacked('#9e683f'));
        b.fillEllipse(8, 8.0, 4.6, 2.5, hexToPacked('#f2b644'));
        b.fillRect(5, 6, 2, 2, hexToPacked('#e6453c'));
        b.fillRect(9, 6, 2, 2, hexToPacked('#d93860'));
        b.fillRect(7, 5, 2, 2, hexToPacked('#73d455'));
      });
      break;
    case 'baked_potato':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 9.2, 5.0, 3.6, hexToPacked('#a87236'));
        b.fillEllipse(7.5, 8.0, 3.2, 1.8, hexToPacked('#f2d06b'));
        b.fillRect(7, 7, 2, 2, hexToPacked('#fff3b0'));
        b.setHex(6, 4, '#e6edf2');
        b.setHex(9, 3, '#e6edf2');
      });
      break;
    case 'cooked_mushroom':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(3, 12, 13, 4, 0.5, 0.5, hexToPacked('#8c623d'), hexToPacked('#b58453'), hexToPacked('#d9ab75'));
        b.fillEllipse(6, 9, 2.4, 2.0, hexToPacked('#b56338'));
        b.fillEllipse(10, 6, 2.4, 2.0, hexToPacked('#cf7844'));
        b.setHex(5, 8, '#f0a66e');
        b.setHex(9, 5, '#f0a66e');
      });
      break;
    case 'cooked_veggies':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10, 5.4, 2.8, hexToPacked('#805434'));
        b.fillRect(4, 7, 3, 2, hexToPacked('#f0822b'));
        b.fillRect(8, 7, 4, 2, hexToPacked('#e6be5c'));
        b.fillRect(6, 6, 3, 2, hexToPacked('#59ba54'));
        b.setHex(7, 3, '#eef4f7');
        b.setHex(10, 4, '#eef4f7');
      });
      break;
    case 'veggie_soup':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10.4, 5.4, 3.0, hexToPacked('#784c2e'));
        b.fillEllipse(8, 8.4, 4.6, 2.0, hexToPacked('#e38136'));
        b.setHex(6, 8, '#f5d262');
        b.setHex(9, 8, '#65cf59');
        b.setHex(8, 9, '#f25c3c');
        b.setHex(6, 4, '#f0f7fa');
        b.setHex(9, 3, '#f0f7fa');
        b.setHex(9, 5, '#d5e4eb');
      });
      break;
    case 'tomato_soup':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10.4, 5.4, 3.0, hexToPacked('#784c2e'));
        b.fillEllipse(8, 8.4, 4.6, 2.0, hexToPacked('#d93c2e'));
        b.setHex(7, 8, '#fff2d6');
        b.setHex(8, 8, '#fff2d6');
        b.setHex(9, 7, '#63cf59');
        b.setHex(6, 4, '#f0f7fa');
        b.setHex(9, 3, '#f0f7fa');
      });
      break;
    case 'cooked_corn':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(3, 13, 12, 4, 0.6, 0.6, hexToPacked('#6e4425'), hexToPacked('#8f5d38'), hexToPacked('#ad7549'));
        b.drawTaperedBranch(6, 10, 12, 4, 2.2, 1.9, hexToPacked('#b56e1b'), hexToPacked('#f0b637'), hexToPacked('#ffe86e'));
        b.setHex(8, 7, '#6e3714');
        b.setHex(10, 6, '#6e3714');
        b.setHex(6, 4, '#eef4f7');
        b.setHex(8, 2, '#eef4f7');
      });
      break;
    case 'veggie_mix':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10.4, 5.4, 2.8, hexToPacked('#8c5b38'));
        b.fillEllipse(8, 8.0, 4.4, 2.4, hexToPacked('#78cf55'));
        b.fillRect(5, 7, 2, 2, hexToPacked('#e64538'));
        b.fillRect(9, 6, 2, 2, hexToPacked('#c76fa0'));
        b.fillRect(7, 6, 2, 2, hexToPacked('#a8ed7e'));
      });
      break;
    case 'banana_dish':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10.2, 5.4, 2.8, hexToPacked('#80502f'));
        b.fillEllipse(8, 8.2, 4.6, 2.3, hexToPacked('#ebad3b'));
        b.fillRect(5, 7, 2, 2, hexToPacked('#ffe675'));
        b.fillRect(8, 7, 3, 2, hexToPacked('#ffe675'));
        b.setHex(9, 6, '#60bf52');
        b.setHex(6, 4, '#f0f7fa');
      });
      break;
    case 'waterskin_empty':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 9.5, 4.2, 4.0, hexToPacked('#946c47'));
        b.fillEllipse(7, 8.5, 2.2, 2.2, hexToPacked('#b88c5e'));
        b.fillRect(7, 3, 2, 3, hexToPacked('#6e4c2e'));
        b.fillRect(6, 5, 4, 1, hexToPacked('#d4b46a'));
      });
      break;
    case 'waterskin_full':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 9.5, 4.4, 4.1, hexToPacked('#8c6440'));
        b.fillEllipse(8, 9.6, 2.8, 2.5, hexToPacked('#3caee0'));
        b.setHex(7, 8, '#9be8ff');
        b.fillRect(7, 3, 2, 3, hexToPacked('#6e4c2e'));
        b.fillRect(6, 5, 4, 1, hexToPacked('#54c8f0'));
      }, '#162836');
      break;
    case 'coconut_drink':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10.0, 4.6, 3.6, hexToPacked('#734a2d'));
        b.fillEllipse(8, 7.6, 4.2, 2.0, hexToPacked('#f5f2e6'));
        b.fillEllipse(8, 7.6, 3.2, 1.3, hexToPacked('#64d8cf'));
        b.drawTaperedBranch(9, 7, 12, 2, 0.7, 0.6, hexToPacked('#b58d3d'), hexToPacked('#e3bd5c'), hexToPacked('#ffe58c'));
      }, '#24140b');
      break;
    case 'wood_axe':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(3, 13, 11, 4, 1.0, 0.9, hexToPacked('#5c3822'), hexToPacked('#8c5936'), hexToPacked('#b57c4e'));
        b.fillRect(9, 3, 4, 5, hexToPacked('#9ba3b5'));
        b.fillRect(11, 3, 2, 5, hexToPacked('#dce2ed'));
        b.fillRect(8, 4, 2, 2, hexToPacked('#636a7a'));
      });
      break;
    case 'stone_pickaxe':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(3, 13, 11, 5, 1.0, 0.9, hexToPacked('#5c3822'), hexToPacked('#8c5936'), hexToPacked('#b57c4e'));
        b.fillRect(6, 3, 6, 2, hexToPacked('#9ba1b3'));
        b.fillRect(11, 4, 2, 5, hexToPacked('#9ba1b3'));
        b.setHex(5, 4, '#cfd4e0');
        b.setHex(12, 9, '#cfd4e0');
        b.fillRect(9, 3, 2, 2, hexToPacked('#cfd4e0'));
      });
      break;
    case 'campfire':
      canvas = makeIcon((b) => {
        b.fillRect(3, 10, 10, 3, hexToPacked('#784a2d'));
        b.fillEllipse(8, 12, 5.2, 1.8, hexToPacked('#858899'));
        b.fillEllipse(8, 7.6, 3.2, 3.6, hexToPacked('#eb6a24'));
        b.fillEllipse(8, 8.5, 2.0, 2.5, hexToPacked('#f7b538'));
        b.fillRect(7, 8, 2, 2, hexToPacked('#fff199'));
      });
      break;
    case 'crafting_table':
      canvas = makeIcon((b) => {
        b.fillRect(2, 5, 12, 4, hexToPacked('#c98e53'));
        b.fillRect(2, 5, 12, 1, hexToPacked('#e8ba7d'));
        b.fillRect(3, 9, 2, 4, hexToPacked('#7a4b2b'));
        b.fillRect(11, 9, 2, 4, hexToPacked('#7a4b2b'));
        b.fillRect(5, 9, 6, 2, hexToPacked('#99623b'));
        b.fillRect(5, 6, 6, 1, hexToPacked('#7a4b2b'));
      });
      break;
    case 'storage_chest':
      canvas = makeIcon((b) => {
        b.fillRect(2, 4, 12, 9, hexToPacked('#a86e3b'));
        b.fillRect(2, 4, 12, 3, hexToPacked('#cc9254'));
        b.fillRect(2, 7, 12, 1, hexToPacked('#4f311b'));
        b.fillRect(4, 4, 1, 9, hexToPacked('#6e4726'));
        b.fillRect(11, 4, 1, 9, hexToPacked('#6e4726'));
        b.fillRect(7, 6, 2, 3, hexToPacked('#f0c850'));
      });
      break;
    case 'bed':
      canvas = makeIcon((b) => {
        b.fillRect(2, 5, 2, 8, hexToPacked('#7d4c2c'));
        b.fillRect(12, 7, 2, 6, hexToPacked('#7d4c2c'));
        b.fillRect(4, 7, 8, 5, hexToPacked('#a82e3d'));
        b.fillRect(4, 7, 4, 3, hexToPacked('#f2ece0'));
        b.fillRect(7, 7, 5, 2, hexToPacked('#cc4152'));
        b.fillRect(4, 11, 8, 1, hexToPacked('#7d4c2c'));
      });
      break;
    case 'furnace':
      canvas = makeIcon((b) => {
        b.fillRect(3, 3, 10, 10, hexToPacked('#7e8394'));
        b.fillRect(3, 3, 10, 2, hexToPacked('#adb3c4'));
        b.fillRect(6, 2, 4, 2, hexToPacked('#666b7a'));
        b.fillRect(5, 8, 6, 5, hexToPacked('#241c1a'));
        b.fillRect(6, 9, 4, 3, hexToPacked('#f07224'));
        b.fillRect(7, 10, 2, 2, hexToPacked('#ffd15c'));
      }, '#1e212b');
      break;
    case 'wheat':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(4, 13, 12, 4, 1.0, 0.7, hexToPacked('#b5821d'), hexToPacked('#e8be43'), hexToPacked('#ffea85'));
        b.drawTaperedBranch(6, 13, 13, 6, 0.9, 0.6, hexToPacked('#b5821d'), hexToPacked('#e8be43'), hexToPacked('#ffea85'));
        b.fillRect(5, 9, 4, 2, hexToPacked('#a36f2c'));
      }, '#38260c');
      break;
    case 'pumpkin':
      canvas = makeIcon((b) => {
        b.fillRect(7, 3, 2, 3, hexToPacked('#4a8f3d'));
        b.fillEllipse(8, 9.5, 5.2, 4.0, hexToPacked('#ed7521'));
        b.fillEllipse(6.8, 8.5, 2.6, 2.4, hexToPacked('#ffaa4f'));
        b.fillRect(6, 6, 1, 7, hexToPacked('#b34b14'));
        b.fillRect(10, 6, 1, 7, hexToPacked('#b34b14'));
      }, '#361708');
      break;
    case 'bread':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 9.4, 5.4, 3.6, hexToPacked('#b56e28'));
        b.fillEllipse(8, 8.0, 4.8, 2.4, hexToPacked('#e8ad4d'));
        b.setHex(6, 7, '#fff0b8');
        b.setHex(9, 7, '#fff0b8');
      }, '#361f0b');
      break;
    case 'roasted_pumpkin':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10, 5.2, 3.0, hexToPacked('#944318'));
        b.fillEllipse(8, 8.2, 4.4, 2.4, hexToPacked('#f28529'));
        b.setHex(6, 7, '#ffcf70');
        b.setHex(9, 4, '#eef4f7');
      });
      break;
    case 'pumpkin_soup':
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10.4, 5.4, 3.0, hexToPacked('#784c2e'));
        b.fillEllipse(8, 8.4, 4.6, 2.0, hexToPacked('#f28c29'));
        b.setHex(7, 8, '#ffe79e');
        b.setHex(9, 8, '#ffe79e');
        b.setHex(6, 4, '#f0f7fa');
        b.setHex(9, 3, '#f0f7fa');
      });
      break;
    case 'wooden_hoe':
      canvas = makeIcon((b) => {
        b.drawTaperedBranch(3, 13, 12, 4, 1.0, 0.9, hexToPacked('#5c3822'), hexToPacked('#8c5936'), hexToPacked('#b57c4e'));
        b.fillRect(8, 3, 5, 2, hexToPacked('#9e683d'));
        b.fillRect(11, 5, 2, 4, hexToPacked('#c78d57'));
        b.setHex(12, 8, '#e3ad74');
      });
      break;
    case 'watering_can':
      canvas = makeIcon((b) => {
        b.fillRect(4, 6, 7, 7, hexToPacked('#5697c4'));
        b.fillRect(4, 6, 7, 2, hexToPacked('#82c2ed'));
        b.fillRect(3, 5, 2, 5, hexToPacked('#3b739c'));
        b.drawTaperedBranch(11, 10, 14, 6, 1.1, 0.8, hexToPacked('#3b739c'), hexToPacked('#6fb0db'), hexToPacked('#a3dcf7'));
        b.setHex(14, 5, '#d6f4ff');
      }, '#162838');
      break;
    case 'carrot_seed':
    case 'potato_seed':
    case 'tomato_seed':
    case 'cabbage_seed':
    case 'corn_seed':
    case 'onion_seed':
    case 'wheat_seed':
    case 'pumpkin_seed': {
      const bandColor: Record<string, string> = {
        carrot_seed: '#f08229',
        potato_seed: '#cfa363',
        tomato_seed: '#e33c32',
        cabbage_seed: '#6ed459',
        corn_seed: '#f2c844',
        onion_seed: '#b56290',
        wheat_seed: '#e8be43',
        pumpkin_seed: '#f59c3d',
      };
      const accent = hexToPacked(bandColor[itemId] ?? '#d9ba68');
      canvas = makeIcon((b) => {
        b.fillEllipse(8, 10, 4.6, 3.8, hexToPacked('#b8976a'));
        b.fillRect(5, 4, 6, 3, hexToPacked('#d6b98b'));
        b.fillRect(4, 6, 8, 2, hexToPacked('#8f6942'));
        b.fillEllipse(8, 10, 2.2, 2.0, accent);
      }, '#2e2014');
      break;
    }
    // --- V7.2 Gates & Interior Furniture Icons ---
    case 'wood_gate':
    case 'dark_wood_gate':
    case 'stone_gate':
    case 'copper_gate': {
      const gatePal: Record<string, [string, string, string]> = {
        wood_gate: ['#d49a5d', '#9e693a', '#6b4222'],
        dark_wood_gate: ['#7d4e31', '#57341e', '#361f10'],
        stone_gate: ['#c2c8d6', '#8f96a8', '#5e6473'],
        copper_gate: ['#eb8d54', '#b85f30', '#783a1b'],
      };
      const [cHi, cMid, cDk] = gatePal[itemId] ?? gatePal.wood_gate;
      canvas = makeIcon((b) => {
        b.fillRect(2, 3, 2, 10, hexToPacked(cDk));
        b.fillRect(2, 3, 2, 2, hexToPacked(cHi));
        b.fillRect(12, 3, 2, 10, hexToPacked(cDk));
        b.fillRect(12, 3, 2, 2, hexToPacked(cHi));
        b.fillRect(4, 5, 4, 6, hexToPacked(cMid));
        b.fillRect(8, 5, 4, 6, hexToPacked(cMid));
        b.fillRect(4, 5, 8, 1, hexToPacked(cHi));
        b.fillRect(4, 10, 8, 1, hexToPacked(cDk));
        b.fillRect(7, 5, 2, 6, hexToPacked(cDk));
        b.setHex(6, 8, '#f0cf62');
        b.setHex(9, 8, '#f0cf62');
      });
      break;
    }
    case 'basic_bed':
    case 'wooden_bed':
    case 'advanced_bed': {
      const quilt = itemId === 'advanced_bed' ? '#9b59d4' : itemId === 'wooden_bed' ? '#4888c9' : '#c95c4b';
      const quiltHi = itemId === 'advanced_bed' ? '#c99cff' : itemId === 'wooden_bed' ? '#7ab8f5' : '#ed8674';
      const frame = itemId === 'advanced_bed' ? '#e8b948' : '#8f5630';
      canvas = makeIcon((b) => {
        b.fillRect(2, 5, 2, 7, hexToPacked(frame));
        b.fillRect(12, 7, 2, 5, hexToPacked(frame));
        b.fillRect(3, 8, 10, 3, hexToPacked('#6e4023'));
        b.fillRect(4, 6, 3, 2, hexToPacked('#f2ede2'));
        b.fillRect(6, 6, 7, 3, hexToPacked(quilt));
        b.fillRect(7, 6, 5, 1, hexToPacked(quiltHi));
        if (itemId === 'advanced_bed') {
          b.fillRect(2, 2, 12, 2, hexToPacked('#7a3bb0'));
          b.fillRect(2, 2, 1, 5, hexToPacked('#e8b948'));
          b.fillRect(13, 2, 1, 6, hexToPacked('#e8b948'));
        }
      });
      break;
    }
    case 'small_chest':
    case 'large_chest': {
      const isLg = itemId === 'large_chest';
      canvas = makeIcon((b) => {
        b.fillRect(3, 5, 10, 7, hexToPacked(isLg ? '#70492e' : '#a86b3a'));
        b.fillRect(3, 5, 10, 2, hexToPacked(isLg ? '#91603f' : '#cf925b'));
        b.fillRect(3, 8, 10, 1, hexToPacked('#3b271a'));
        if (isLg) {
          b.fillRect(3, 5, 1, 7, hexToPacked('#9aa3b8'));
          b.fillRect(12, 5, 1, 7, hexToPacked('#9aa3b8'));
        }
        b.fillRect(7, 7, 2, 3, hexToPacked(isLg ? '#d6dde8' : '#e6be53'));
      });
      break;
    }
    case 'wardrobe':
    case 'storage_cabinet': {
      const isCab = itemId === 'storage_cabinet';
      canvas = makeIcon((b) => {
        b.fillRect(4, 2, 8, 11, hexToPacked(isCab ? '#5d8a7b' : '#7d4a2c'));
        b.fillRect(4, 2, 8, 2, hexToPacked(isCab ? '#82b5a4' : '#ab6b43'));
        b.fillRect(7, 4, 2, 8, hexToPacked('#362115'));
        if (isCab) {
          b.fillRect(5, 5, 2, 3, hexToPacked('#b8ebfa'));
          b.fillRect(9, 5, 2, 3, hexToPacked('#b8ebfa'));
        }
        b.setHex(6, 7, '#f2cc63');
        b.setHex(9, 7, '#f2cc63');
      });
      break;
    }
    case 'wooden_table': {
      canvas = makeIcon((b) => {
        b.fillRect(2, 5, 12, 3, hexToPacked('#d49a5d'));
        b.fillRect(2, 5, 12, 1, hexToPacked('#ecc082'));
        b.fillRect(3, 8, 2, 5, hexToPacked('#7a4b2a'));
        b.fillRect(11, 8, 2, 5, hexToPacked('#7a4b2a'));
      });
      break;
    }
    case 'interior_workbench':
    case 'crafting_desk': {
      const isDesk = itemId === 'crafting_desk';
      canvas = makeIcon((b) => {
        b.fillRect(2, 6, 12, 3, hexToPacked(isDesk ? '#7b589c' : '#b87d48'));
        b.fillRect(2, 6, 12, 1, hexToPacked(isDesk ? '#a67fcc' : '#e0a96e'));
        b.fillRect(3, 9, 2, 4, hexToPacked('#593722'));
        b.fillRect(11, 9, 2, 4, hexToPacked('#593722'));
        b.fillRect(4, 4, 4, 2, hexToPacked(isDesk ? '#e8e0cc' : '#8d96a8'));
        b.fillRect(10, 4, 2, 2, hexToPacked(isDesk ? '#74d6f5' : '#d65249'));
      });
      break;
    }
    case 'wooden_chair':
    case 'oak_stool':
    case 'padded_bench': {
      canvas = makeIcon((b) => {
        if (itemId === 'oak_stool') {
          b.fillRect(4, 6, 8, 2, hexToPacked('#d9a46c'));
          b.fillRect(5, 8, 2, 5, hexToPacked('#7a4b2a'));
          b.fillRect(9, 8, 2, 5, hexToPacked('#7a4b2a'));
        } else if (itemId === 'padded_bench') {
          b.fillRect(2, 6, 12, 3, hexToPacked('#c74c52'));
          b.fillRect(2, 6, 12, 1, hexToPacked('#ed7b80'));
          b.fillRect(3, 9, 2, 4, hexToPacked('#6e4023'));
          b.fillRect(11, 9, 2, 4, hexToPacked('#6e4023'));
        } else {
          b.fillRect(4, 3, 2, 10, hexToPacked('#824e2d'));
          b.fillRect(4, 7, 7, 2, hexToPacked('#c98e55'));
          b.fillRect(9, 9, 2, 4, hexToPacked('#6e4023'));
        }
      });
      break;
    }
    case 'tool_rack':
    case 'equipment_rack': {
      const isEq = itemId === 'equipment_rack';
      canvas = makeIcon((b) => {
        b.fillRect(3, 3, 2, 10, hexToPacked('#78492a'));
        b.fillRect(11, 3, 2, 10, hexToPacked('#78492a'));
        b.fillRect(3, 4, 10, 2, hexToPacked('#a86f46'));
        b.fillRect(5, 6, 2, 6, hexToPacked(isEq ? '#6999db' : '#9ca5b8'));
        b.fillRect(9, 6, 2, 6, hexToPacked(isEq ? '#e0b351' : '#85c470'));
      });
      break;
    }
    case 'bookshelf': {
      canvas = makeIcon((b) => {
        b.fillRect(3, 2, 10, 12, hexToPacked('#704225'));
        b.fillRect(4, 3, 8, 4, hexToPacked('#3b2213'));
        b.fillRect(4, 8, 8, 4, hexToPacked('#3b2213'));
        b.fillRect(4, 4, 2, 3, hexToPacked('#d64545'));
        b.fillRect(6, 4, 2, 3, hexToPacked('#4888c9'));
        b.fillRect(9, 4, 2, 3, hexToPacked('#62bd5e'));
        b.fillRect(5, 9, 2, 3, hexToPacked('#e6be53'));
        b.fillRect(8, 9, 3, 3, hexToPacked('#a663cc'));
      });
      break;
    }
    case 'potted_plant': {
      canvas = makeIcon((b) => {
        b.fillRect(5, 9, 6, 4, hexToPacked('#b55936'));
        b.fillRect(4, 8, 8, 2, hexToPacked('#d6744b'));
        b.fillEllipse(8, 5.5, 4.2, 3.0, hexToPacked('#49a84c'));
        b.fillEllipse(7, 4.5, 2.2, 1.8, hexToPacked('#7ce06b'));
      });
      break;
    }
    case 'woven_rug': {
      canvas = makeIcon((b) => {
        b.fillRect(2, 4, 12, 8, hexToPacked('#b83942'));
        b.fillRect(3, 5, 10, 6, hexToPacked('#e6b85c'));
        b.fillRect(4, 6, 8, 4, hexToPacked('#cf4852'));
        b.fillRect(6, 7, 4, 2, hexToPacked('#f5e4b8'));
      });
      break;
    }
    case 'wall_tapestry': {
      canvas = makeIcon((b) => {
        b.fillRect(3, 2, 10, 2, hexToPacked('#9c693b'));
        b.fillRect(4, 4, 8, 8, hexToPacked('#2d598a'));
        b.fillRect(6, 6, 4, 4, hexToPacked('#f2c84b'));
        b.fillRect(4, 12, 8, 1, hexToPacked('#e0ad42'));
      });
      break;
    }
    case 'floor_lamp':
    case 'magical_lantern':
    case 'floating_orb':
    case 'magical_crystal':
    case 'area_light_device': {
      const glowMap: Record<string, [string, string]> = {
        floor_lamp: ['#ffbf5e', '#fff2c2'],
        magical_lantern: ['#54f0e8', '#d4fffa'],
        floating_orb: ['#b875ff', '#f0d9ff'],
        magical_crystal: ['#6cb8ff', '#dcf0ff'],
        area_light_device: ['#e8f2ff', '#ffffff'],
      };
      const [gMid, gHi] = glowMap[itemId] ?? glowMap.floor_lamp;
      canvas = makeIcon((b) => {
        if (itemId === 'floating_orb') {
          b.fillEllipse(8, 6.5, 4.2, 4.2, hexToPacked(gMid));
          b.fillEllipse(7, 5.5, 2.0, 2.0, hexToPacked(gHi));
          b.fillRect(6, 12, 4, 2, hexToPacked('#594c6e'));
        } else if (itemId === 'magical_crystal') {
          b.fillRect(6, 2, 4, 9, hexToPacked(gMid));
          b.fillRect(7, 3, 2, 7, hexToPacked(gHi));
          b.fillRect(4, 11, 8, 3, hexToPacked('#6e788f'));
        } else if (itemId === 'area_light_device') {
          b.fillRect(6, 6, 4, 7, hexToPacked('#8a92a6'));
          b.fillEllipse(8, 4.5, 4.0, 3.0, hexToPacked(gMid));
          b.fillRect(7, 3, 2, 3, hexToPacked(gHi));
        } else {
          b.fillRect(7, 7, 2, 6, hexToPacked(itemId === 'magical_lantern' ? '#4d5d73' : '#7a4b2a'));
          b.fillRect(5, 12, 6, 2, hexToPacked('#52341e'));
          b.fillRect(4, 3, 8, 5, hexToPacked(gMid));
          b.fillRect(6, 4, 4, 3, hexToPacked(gHi));
        }
      });
      break;
    }

    default: {
      const def = getItemDef(itemId);
      canvas = def ? buildV5StyledIcon(def) : makeIcon((b) => {
        b.fillRect(4, 4, 8, 8, hexToPacked('#b8aa95'));
      });
      break;
    }
  }

  canvasCache.set(itemId, canvas);
  return canvas;
}

function shadeHex(hex: string, factor: number): number {
  const clean = hex.replace('#', '');
  const v = parseInt(clean.length === 6 ? clean : 'b8aa95', 16);
  const r = Math.max(0, Math.min(255, Math.round(((v >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((v >> 8) & 255) * factor)));
  const bl = Math.max(0, Math.min(255, Math.round((v & 255) * factor)));
  const outHex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
  return hexToPacked(outHex);
}

function buildV5StyledIcon(def: ItemDefinition): HTMLCanvasElement {
  const c1 = hexToPacked(def.accentColor);
  const cDark = shadeHex(def.accentColor, 0.7);
  const cLite = shadeHex(def.accentColor, 1.25);
  const c2 = hexToPacked(def.secondaryColor ?? '#fff2cc');
  const c2Dark = shadeHex(def.secondaryColor ?? '#fff2cc', 0.72);
  const style = def.iconStyle ?? 'ore_chunk';

  return makeIconCanvas((b) => {
    switch (style) {
      case 'fruit_round': {
        b.fillEllipse(8, 9, 4.6, 4.2, c1);
        b.fillEllipse(6.6, 7.6, 2.2, 2.0, c2);
        b.fillRect(8, 3, 1, 3, hexToPacked('#6e4426'));
        b.fillRect(9, 3, 3, 2, hexToPacked('#5bc24e'));
        break;
      }
      case 'fruit_drop': {
        b.fillEllipse(8, 10.2, 4.2, 3.6, c1);
        b.fillEllipse(8, 6.8, 2.7, 2.8, c1);
        b.fillEllipse(6.8, 7.2, 1.4, 1.8, c2);
        b.fillRect(8, 2, 1, 3, hexToPacked('#6e4426'));
        b.fillRect(9, 3, 2, 2, hexToPacked('#5bc24e'));
        break;
      }
      case 'fruit_oval': {
        b.fillEllipse(8, 8.8, 4.9, 3.5, c1);
        b.fillEllipse(7.2, 7.6, 2.8, 1.6, c2);
        b.fillRect(10, 4, 3, 2, hexToPacked('#5bc24e'));
        break;
      }
      case 'fruit_cluster': {
        b.fillRect(7, 3, 2, 3, hexToPacked('#46a847'));
        b.fillEllipse(6, 9, 2.4, 2.4, cDark);
        b.fillEllipse(10, 9.2, 2.4, 2.4, c1);
        b.fillEllipse(8, 11.4, 2.3, 2.2, c1);
        b.setHex(5, 8, def.secondaryColor ?? '#ffffff');
        b.setHex(9, 8, def.secondaryColor ?? '#ffffff');
        break;
      }
      case 'fruit_melon': {
        b.fillEllipse(8, 9, 5.2, 4.4, c1);
        b.fillEllipse(7, 7.8, 2.6, 2.0, c2);
        b.fillRect(5, 6, 1, 6, cDark);
        b.fillRect(10, 6, 1, 6, cDark);
        b.fillRect(7, 3, 2, 2, hexToPacked('#4a8f3d'));
        break;
      }
      case 'veg_root': {
        b.fillRect(6, 2, 4, 3, hexToPacked('#4eb84b'));
        b.fillRect(5, 3, 2, 2, hexToPacked('#368a38'));
        b.drawTaperedBranch(8, 5, 8, 13, 3.0, 1.0, cDark, c1, c2);
        break;
      }
      case 'veg_leaf': {
        b.fillEllipse(8, 9.2, 4.8, 4.2, cDark);
        b.fillEllipse(8, 8.2, 3.8, 3.2, c1);
        b.fillEllipse(7.2, 7.2, 2.2, 1.8, c2);
        b.fillRect(7, 12, 2, 2, hexToPacked('#e8f2d5'));
        break;
      }
      case 'veg_pepper': {
        b.fillRect(7, 2, 2, 2, hexToPacked('#48a646'));
        b.fillEllipse(8, 7.5, 4.2, 3.8, c1);
        b.fillEllipse(8, 10.6, 3.2, 2.6, cDark);
        b.fillRect(6, 6, 2, 3, c2);
        break;
      }
      case 'veg_pod':
      case 'veg_stalk': {
        b.drawTaperedBranch(4, 12, 11, 3, 1.8, 1.4, cDark, c1, c2);
        b.fillRect(5, 10, 2, 2, cDark);
        b.fillRect(8, 7, 2, 2, c2);
        break;
      }
      case 'seed_pouch': {
        b.fillEllipse(8, 10, 4.6, 3.8, hexToPacked('#b8976a'));
        b.fillRect(5, 4, 6, 3, hexToPacked('#d6b98b'));
        b.fillRect(4, 6, 8, 2, hexToPacked('#8f6942'));
        b.fillEllipse(8, 10, 2.4, 2.0, c1);
        b.setHex(7, 9, def.secondaryColor ?? '#ffffff');
        break;
      }
      case 'sapling': {
        b.fillRect(7, 8, 2, 5, hexToPacked('#6e4426'));
        b.fillEllipse(8, 5.8, 4.0, 3.0, c2);
        b.fillEllipse(6, 6.2, 2.2, 1.8, c1);
        b.fillEllipse(10, 6.6, 2.0, 1.6, c1);
        break;
      }
      case 'juice_bottle': {
        b.fillRect(7, 2, 2, 2, hexToPacked('#a87342'));
        b.fillRect(6, 4, 4, 2, hexToPacked('#bfe8f5'));
        b.fillRect(5, 6, 6, 7, c1);
        b.fillRect(6, 6, 2, 5, c2);
        b.fillRect(5, 11, 6, 2, cDark);
        break;
      }
      case 'tea_cup': {
        b.fillEllipse(8, 10, 4.6, 3.2, hexToPacked('#d9cbb8'));
        b.fillEllipse(8, 8.2, 4.0, 1.7, c1);
        b.fillRect(12, 9, 2, 2, hexToPacked('#b8a894'));
        b.setHex(7, 4, '#eef4f7');
        b.setHex(9, 3, '#eef4f7');
        break;
      }
      case 'jam_jar': {
        b.fillRect(5, 3, 6, 2, hexToPacked('#d9c29c'));
        b.fillRect(4, 5, 8, 8, c1);
        b.fillRect(5, 6, 2, 5, c2);
        b.fillRect(5, 11, 6, 2, cDark);
        break;
      }
      case 'salad_bowl':
      case 'soup_bowl':
      case 'cooked_plate': {
        b.fillEllipse(8, 10.6, 5.4, 2.8, hexToPacked(style === 'cooked_plate' ? '#d9d3c7' : '#855331'));
        b.fillEllipse(8, 8.4, 4.6, 2.2, c1);
        b.fillRect(6, 7, 2, 2, c2);
        b.fillRect(9, 7, 2, 2, cLite);
        if (style === 'soup_bowl') {
          b.setHex(6, 4, '#eef4f7');
          b.setHex(9, 3, '#eef4f7');
        }
        break;
      }
      case 'pie_plate': {
        b.fillEllipse(8, 9.6, 5.4, 3.4, hexToPacked('#d99e4c'));
        b.fillEllipse(8, 8.4, 4.2, 2.3, c1);
        b.fillRect(6, 7, 4, 1, hexToPacked('#f2c879'));
        b.fillRect(7, 6, 1, 4, hexToPacked('#f2c879'));
        break;
      }
      case 'bread_loaf': {
        b.fillEllipse(8, 9.4, 5.2, 3.4, cDark);
        b.fillEllipse(8, 8.0, 4.6, 2.3, c1);
        b.fillRect(6, 7, 4, 1, c2);
        break;
      }
      case 'spell_flask_1':
      case 'spell_flask_2':
      case 'spell_flask_3':
      case 'magic_drink':
      case 'water_flask': {
        const tier = style === 'spell_flask_1' ? 1 : style === 'spell_flask_2' ? 2 : style === 'spell_flask_3' ? 3 : 0;
        b.fillRect(7, 2, 2, 2, hexToPacked('#946338'));
        b.fillRect(6, 4, 4, 2, hexToPacked('#d6f2ff'));
        b.fillEllipse(8, 9.6, tier === 3 ? 4.8 : 4.2, 3.8, cDark);
        b.fillEllipse(8, 9.2, 3.4, 2.8, c1);
        b.fillRect(6, 8, 2, 2, c2);
        if (tier >= 2) {
          b.fillRect(3, 5, 2, 2, hexToPacked('#ffd84d'));
        }
        if (tier === 3) {
          b.fillRect(11, 5, 2, 2, hexToPacked('#ffd84d'));
        }
        break;
      }
      case 'ore_chunk': {
        b.fillEllipse(8, 9, 4.8, 4.0, hexToPacked('#6e7280'));
        b.fillEllipse(6.8, 7.6, 2.6, 2.0, hexToPacked('#9ea3b3'));
        b.fillRect(5, 8, 2, 2, c1);
        b.fillRect(9, 7, 2, 2, c1);
        b.fillRect(8, 10, 2, 2, c2);
        break;
      }
      case 'ingot': {
        b.fillRect(3, 7, 10, 5, cDark);
        b.fillRect(4, 5, 8, 4, c1);
        b.fillRect(5, 5, 5, 2, c2);
        break;
      }
      case 'plate_sheet': {
        b.fillRect(3, 4, 10, 8, cDark);
        b.fillRect(4, 5, 8, 6, c1);
        b.fillRect(4, 5, 4, 2, c2);
        break;
      }
      case 'dust_pouch':
      case 'bag_powder': {
        b.fillEllipse(8, 10.6, 4.8, 3.0, cDark);
        b.fillEllipse(8, 8.6, 3.8, 2.5, c1);
        b.fillEllipse(7.5, 7.2, 2.2, 1.4, c2);
        break;
      }
      case 'crystal_gem': {
        b.fillRect(6, 3, 4, 9, c1);
        b.fillRect(5, 5, 6, 5, c1);
        b.fillRect(7, 2, 2, 10, c2);
        b.fillRect(7, 11, 3, 2, cDark);
        break;
      }
      case 'stone_block': {
        b.fillRect(3, 4, 10, 8, c1);
        b.fillRect(3, 4, 10, 2, c2);
        b.fillRect(3, 10, 10, 2, cDark);
        b.fillRect(7, 4, 1, 8, cDark);
        break;
      }
      case 'wood_bundle': {
        b.fillRect(2, 5, 11, 5, c1);
        b.fillRect(2, 5, 11, 2, c2);
        b.fillRect(11, 6, 3, 4, hexToPacked('#e3b87d'));
        break;
      }
      case 'herb_flower': {
        b.fillRect(7, 7, 2, 6, hexToPacked('#3a8f47'));
        b.fillRect(5, 9, 2, 2, hexToPacked('#59bd5e'));
        b.fillRect(9, 9, 2, 2, hexToPacked('#59bd5e'));
        b.fillEllipse(8, 5, 3.2, 2.8, c1);
        b.fillEllipse(8, 5, 1.4, 1.4, c2);
        break;
      }
      case 'mushroom_glow': {
        b.fillRect(6, 8, 4, 5, hexToPacked('#d9ebe6'));
        b.fillEllipse(8, 6.4, 5.0, 3.2, c1);
        b.setHex(6, 5, def.secondaryColor ?? '#ffffff');
        b.setHex(10, 6, def.secondaryColor ?? '#ffffff');
        break;
      }
      case 'relic_coin': {
        b.fillEllipse(8, 8, 5.0, 5.0, cDark);
        b.fillEllipse(8, 8, 4.0, 4.0, c1);
        b.fillRect(7, 6, 2, 4, c2);
        break;
      }
      case 'relic_idol': {
        b.fillRect(5, 3, 6, 10, cDark);
        b.fillRect(6, 4, 4, 8, c1);
        b.fillRect(6, 5, 1, 1, c2);
        b.fillRect(9, 5, 1, 1, c2);
        b.fillRect(6, 8, 4, 1, c2);
        break;
      }
      case 'relic_gem': {
        b.fillEllipse(8, 8, 4.8, 4.6, cDark);
        b.fillEllipse(8, 7.6, 3.6, 3.4, c1);
        b.fillRect(6, 5, 2, 2, c2);
        break;
      }
      case 'tool_axe': {
        b.drawTaperedBranch(3, 13, 11, 4, 1.0, 0.9, hexToPacked('#5c3822'), hexToPacked('#8c5936'), hexToPacked('#b57c4e'));
        b.fillRect(9, 3, 4, 5, c1);
        b.fillRect(11, 3, 2, 5, c2);
        break;
      }
      case 'tool_pickaxe': {
        b.drawTaperedBranch(3, 13, 11, 5, 1.0, 0.9, hexToPacked('#5c3822'), hexToPacked('#8c5936'), hexToPacked('#b57c4e'));
        b.fillRect(6, 3, 6, 2, c1);
        b.fillRect(11, 4, 2, 5, c1);
        b.fillRect(9, 3, 3, 2, c2);
        break;
      }
      case 'tool_hoe': {
        b.drawTaperedBranch(3, 13, 12, 4, 1.0, 0.9, hexToPacked('#5c3822'), hexToPacked('#8c5936'), hexToPacked('#b57c4e'));
        b.fillRect(8, 3, 5, 2, c1);
        b.fillRect(11, 5, 2, 4, c2);
        break;
      }
      case 'tool_sickle': {
        b.drawTaperedBranch(3, 13, 7, 9, 1.0, 0.9, hexToPacked('#6e4426'), hexToPacked('#99623b'), hexToPacked('#b87c4f'));
        b.fillRect(6, 4, 6, 2, c1);
        b.fillRect(10, 5, 2, 4, c2);
        break;
      }
      case 'tool_device': {
        b.fillRect(6, 3, 4, 10, c1);
        b.fillEllipse(8, 5, 3.0, 2.2, c2);
        b.fillRect(5, 9, 6, 2, hexToPacked('#6e4426'));
        break;
      }
      case 'machine_box': {
        b.fillRect(3, 4, 10, 9, cDark);
        b.fillRect(3, 4, 10, 3, c1);
        b.fillRect(6, 8, 4, 4, c2);
        b.fillRect(5, 2, 6, 2, c2Dark);
        break;
      }
      case 'lantern': {
        b.fillRect(6, 2, 4, 2, cDark);
        b.fillRect(4, 4, 8, 8, c1);
        b.fillRect(6, 6, 4, 4, c2);
        b.fillRect(4, 12, 8, 2, cDark);
        break;
      }
      case 'fence_post': {
        b.fillRect(3, 4, 3, 9, c1);
        b.fillRect(10, 4, 3, 9, c1);
        b.fillRect(2, 6, 12, 2, c2);
        b.fillRect(2, 10, 12, 2, cDark);
        break;
      }
      case 'iso_tile': {
        const ts = def.tileSpec;
        const base = hexToPacked(ts?.baseColor ?? def.accentColor);
        const acc = hexToPacked(ts?.accentColor ?? def.secondaryColor ?? '#ffffff');
        const brd = hexToPacked(ts?.borderColor ?? '#3a3a45');
        for (let y = 4; y <= 12; y++) {
          const halfW = 6 - Math.abs(y - 8) * 1.4;
          for (let x = Math.round(8 - halfW); x <= Math.round(8 + halfW); x++) {
            const isEdge = Math.abs(x - (8 - halfW)) < 1 || Math.abs(x - (8 + halfW)) < 1;
            b.set(x, y, isEdge ? brd : (x + y) % 3 === 0 ? acc : base);
          }
        }
        break;
      }
      case 'decor_prop':
      default: {
        b.fillRect(5, 4, 6, 8, cDark);
        b.fillRect(6, 5, 4, 5, c1);
        b.fillEllipse(8, 5, 3.2, 2.2, c2);
        break;
      }
    }
  });
}

export function getItemIconUrl(itemId: string): string {
  const cached = iconCache.get(itemId);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';
  const url = buildItemIconCanvas(itemId).toDataURL();
  iconCache.set(itemId, url);
  return url;
}
