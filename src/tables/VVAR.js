import * as r from '../restructure';
import { DeltaSetIndexMap } from './HVAR';
import { ItemVariationStore } from './variations';

export default new r.Struct({
  majorVersion: r.uint16,
  minorVersion: r.uint16,
  itemVariationStore: new r.Pointer(r.uint32, ItemVariationStore),
  advanceHeightMapping: new r.Pointer(r.uint32, DeltaSetIndexMap),
  TSBMapping: new r.Pointer(r.uint32, DeltaSetIndexMap),
  BSBMapping: new r.Pointer(r.uint32, DeltaSetIndexMap),
  verticalOriginMapping: new r.Pointer(r.uint32, DeltaSetIndexMap),
});
