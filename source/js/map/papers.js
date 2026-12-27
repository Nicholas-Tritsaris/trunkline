/** The three map papers. Every colour the map draws with is here. */
const atlas = {
  id: 'atlas', name: 'Road atlas',
  water: '#a3bdd3', grid: 'rgba(255,255,255,.16)', shelf: '#b9cfe0', shade: 'rgba(40,62,84,.32)', coast: '#6f8496',
  land: '#f3efe4', district: ['#e9e2d1', '#f6f2e8'], districtLine: 'rgba(146,132,102,.5)',
  street: '#fffefa', streetEdge: '#c9bfa9',
  highway: '#f7c64a', highwayEdge: '#a8741a', minor: '#fdf3cf', ferry: '#2f6f96', copy: '#8b4a78', fork: '#a83232', packageRoad: 'rgba(122,92,40,.34)',
  text: '#1d2429', soft: '#6a604c', halo: 'rgba(255,255,255,.92)', sea: '#5c81a3', seaHalo: 'rgba(163,189,211,.9)',
  veil: 'rgba(214,223,230,.7)', pick: '#e8620c', pickEdge: '#7a2f00', shield: '#ffffff', shieldText: '#5a3d08', tileDark: 0.42, linkAlpha: 0.42,
};
const graph = {
  ...atlas, id: 'graph', name: 'Graph paper',
  water: '#fbfcfa', grid: 'rgba(108,158,190,.34)', shelf: '#f3f7f6', shade: 'rgba(60,70,80,.2)', coast: '#5d6f7d',
  land: '#ffffff', district: ['#eef3f5', '#f8fafa'], districtLine: 'rgba(94,120,140,.45)', street: '#dfe7ea', streetEdge: '#a3b3bd',
  highway: '#f2b632', sea: '#9bb0bf', seaHalo: 'rgba(251,252,250,.9)', veil: 'rgba(251,252,250,.76)', packageRoad: 'rgba(122,92,40,.28)',
};
const blueprint = {
  ...atlas, id: 'blueprint', name: 'Blueprint',
  water: '#2a5080', grid: 'rgba(190,214,240,.13)', shelf: '#305888', shade: 'rgba(12,28,52,.4)', coast: '#c3d8ee',
  land: '#3a6596', district: ['#335c8c', '#416da0'], districtLine: 'rgba(200,220,242,.4)', street: '#7fa3c9', streetEdge: '#2c537f',
  highway: '#e9ecd8', highwayEdge: '#24466f', minor: '#9db9d6', ferry: '#a9d2e8', copy: '#e0b7d2', fork: '#f0b0a0', packageRoad: 'rgba(214,228,242,.26)',
  text: '#f2f6fb', soft: '#c6d8ec', halo: 'rgba(38,72,114,.92)', sea: '#8db0d6', seaHalo: 'rgba(42,80,128,.9)',
  veil: 'rgba(38,72,114,.72)', pick: '#ffb03b', pickEdge: '#5a3200', shield: '#f3f6fa', shieldText: '#1e3d63', tileDark: 0.5, linkAlpha: 0.6,
};
export const PAPERS = { atlas, graph, blueprint };
