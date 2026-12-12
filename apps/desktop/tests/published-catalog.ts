import access from '../../../problems/access.json' with { type: 'json' };

// The library includes locked titles. The installed MCP server ships only Free material.
export const libraryIds = Object.keys(access.coding).sort();
export const bundledIds = Object.entries(access.coding)
  .filter(([, tier]) => tier === 'free')
  .map(([id]) => id)
  .sort();
export const bundledDesignIds = Object.entries(access.design)
  .filter(([, tier]) => tier === 'free')
  .map(([id]) => id)
  .sort();
export const connectedStatus = `MCP connected · ${libraryIds.length} problems`;
