/** Cut-paper panels in model space. The same creases and hinge points are used on the canvas and in Three.js. */
export type PaperKind = "bird" | "rabbit" | "whale";
export type PaperVertex = readonly [number, number, number];
export type PaperFacet = {
  part: "body" | "front" | "back";
  color: number;
  vertices: readonly [PaperVertex, PaperVertex, PaperVertex];
};

// Each side of a raised crease catches a different colour of the paper.
function panel(part: PaperFacet["part"], ridge: PaperVertex, outline: readonly PaperVertex[], colors: readonly number[]): PaperFacet[] {
  return outline.map((corner, i) => ({
    part, color: colors[i % colors.length], vertices: [ridge, corner, outline[(i + 1) % outline.length]],
  }));
}

function eye(x: number, y: number, z: number): PaperFacet[] {
  return [
    ...panel("body", [x, y, z + .008], [
      [x - .036, y + .004, z], [x - .017, y + .038, z], [x + .020, y + .030, z],
      [x + .034, y - .012, z], [x - .004, y - .035, z],
    ], [0x302c48]),
    { part: "body", color: 0xfff9dd, vertices: [[x - .018, y + .007, z + .011], [x - .011, y + .026, z + .011], [x + .006, y + .013, z + .011]] },
  ];
}

export const LIBRARY_PAPER_HINGES: Record<PaperKind, { front: PaperVertex; back: PaperVertex }> = {
  bird: { front: [-.04, .03, .09], back: [.04, .08, -.05] },
  rabbit: { front: [-.27, .20, .10], back: [-.31, .23, -.03] },
  whale: { front: [-.01, -.08, .11], back: [.32, .05, -.02] },
};

const bird: PaperFacet[] = [
  // Far wing, forked tail and folded belly of a little golden swallow.
  ...panel("back", [.11, .25, -.04], [[-.12, .05, -.01], [-.13, .51, -.1], [.11, .36, -.14], [.27, .20, -.14], [.18, .01, -.02]], [0xc37853, 0xffcf79, 0xe9a356, 0xac614a]),
  ...panel("body", [.26, .02, .01], [[.10, -.10, .01], [.60, -.115, -.04], [.44, .015, -.01], [.63, .13, -.04], [.15, .12, .02]], [0xbb694b, 0xec9d4f, 0xffda80]),
  ...panel("body", [-.08, .015, .14], [[-.39, .06, .035], [-.25, .17, .03], [.17, .10, .035], [.35, .045, .01], [.09, -.14, .035], [-.18, -.21, .055]], [0xffe9a2, 0xffcc60, 0xf1a047, 0xcb7841, 0xf6bc69, 0xffdf86]),
  ...panel("body", [-.34, .14, .14], [[-.47, .15, .055], [-.40, .27, .065], [-.25, .265, .025], [-.19, .14, .045], [-.27, .025, .095], [-.43, .04, .07]], [0xffefa8, 0xffcc69, 0xf5ab55, 0xe59651, 0xffe49c]),
  ...panel("body", [-.48, .115, .075], [[-.44, .16, .05], [-.64, .10, .04], [-.44, .07, .055]], [0x8e5262, 0xba6e52, 0x78475a]),
  ...panel("front", [.16, .26, .19], [[-.13, .015, .12], [-.05, .18, .12], [.39, .57, .05], [.32, .30, .09], [.39, .21, .07], [.15, .01, .13]], [0xffdc74, 0xfff2ad, 0xffca58, 0xec994d, 0xc27847, 0xeeaa53]),
  ...eye(-.38, .165, .15),
];

const rabbit: PaperFacet[] = [
  // The two long ears hinge independently; the raised haunch and paws read in silhouette mid-hop.
  ...panel("back", [-.365, .43, -.005], [[-.31, .18, -.045], [-.49, .60, -.06], [-.48, .69, -.06], [-.38, .65, -.045], [-.22, .26, -.035]], [0x458b86, 0x83ceb4, 0xaddec1, 0x619f93]),
  ...panel("body", [.43, .06, .015], [[.34, .075, -.01], [.45, .20, .015], [.55, .13, .035], [.55, .03, 0], [.44, -.035, .025]], [0xf2eecf, 0xfff8d9, 0xc6dabf]),
  ...panel("body", [.135, -.01, .19], [[-.18, .095, .05], [.03, .235, .02], [.27, .19, .015], [.43, .035, .04], [.35, -.145, .06], [.11, -.215, .08], [-.21, -.14, .07]], [0xaee9bf, 0xc6f4c8, 0x82d8ad, 0x66ae98, 0x4c918d, 0x78c7ad, 0xa3e0b3]),
  ...panel("body", [-.26, -.17, .10], [[-.19, -.095, .08], [-.22, -.22, .07], [-.47, -.265, .07], [-.49, -.215, .085]], [0x649e93, 0x9fd9b7, 0xddf4c9]),
  ...panel("body", [.23, -.12, .15], [[.12, -.04, .11], [.32, -.05, .09], [.38, -.18, .07], [.53, -.25, .08], [.50, -.29, .1], [.22, -.24, .13]], [0xa8e8bd, 0x77bea4, 0x578e86, 0x76af97, 0xd1efc2]),
  ...panel("body", [-.30, .13, .14], [[-.49, .135, .045], [-.40, .27, .045], [-.20, .285, .04], [-.11, .125, .075], [-.19, -.065, .105], [-.39, -.07, .075], [-.54, .035, .065]], [0xd9f3c7, 0xb7e9bd, 0x8fcfab, 0x74b39e, 0xe3f0c5, 0xc8e7bb]),
  ...panel("front", [-.217, .46, .16], [[-.31, .235, .09], [-.26, .54, .09], [-.15, .725, .08], [-.10, .59, .09], [-.17, .30, .11], [-.23, .205, .10]], [0x9ee4be, 0xd8f4ca, 0xffe4b3, 0xe7b6a4, 0x88bda5, 0x70aa9b]),
  {part:"body",color:0xb87882,vertices:[[-.54,.045,.082],[-.49,.057,.098],[-.508,.003,.091]]},
  ...eye(-.395, .143, .15),
];

const whale: PaperFacet[] = [
  // Bifurcated fluke, cream undersides and a curved fin give the shell book a breaching whale.
  ...panel("back", [.42, .135, -.005], [[.28, -.055, -.015], [.38, .17, -.01], [.305, .34, -.045], [.45, .284, -.015], [.50, .196, -.015], [.63, .275, -.035], [.60, .14, -.025], [.44, .035, -.005], [.37, -.085, -.01]], [0xc07382, 0xf19091, 0xffc3a2, 0xec9693, 0xffd0af, 0xdf8190, 0xbe7086]),
  ...panel("body", [-.13, .035, .18], [[-.52, -.04, .04], [-.55, .115, .025], [-.42, .23, .025], [-.17, .28, .025], [.095, .20, .04], [.28, .094, .02], [.40, .078, .01], [.35, -.075, .035], [.12, -.18, .06], [-.205, -.205, .08], [-.44, -.147, .06]], [0xf6aa9d, 0xffcfad, 0xffd6b1, 0xf6a797, 0xe98f8f, 0xd48090, 0xb7758b, 0xdc9b9a, 0xf3c0af, 0xffe2bd, 0xffc8a8]),
  ...panel("body", [-.205, -.145, .15], [[-.52, -.04, .075], [-.28, -.112, .155], [.086, -.095, .17], [.19, -.14, .075], [.02, -.225, .065], [-.23, -.239, .085], [-.44, -.151, .07]], [0xffe3b9, 0xffeac6, 0xdfc0b5, 0xf1d1b6]),
  ...panel("front", [.077, -.20, .17], [[-.07, -.065, .145], [.085, -.072, .13], [.235, -.30, .13], [.199, -.34, .115], [.064, -.277, .14]], [0xf4a19a, 0xeb9998, 0xce7c8e, 0xffc0a8]),
  ...panel("body", [-.23, .34, 0], [[-.18, .245, .01], [-.30, .365, .01], [-.31, .432, .01], [-.23, .416, .01]], [0x92dadc, 0xd7fcde]),
  ...panel("body", [-.12, .35, .005], [[-.18, .245, .01], [-.14, .415, .01], [-.08, .452, .01], [-.067, .389, .01]], [0xc4efdd, 0x7ebdcc]),
  ...eye(-.372, .043, .162),
];

export const LIBRARY_PAPER_ART: Record<PaperKind, readonly PaperFacet[]> = { bird, rabbit, whale };
