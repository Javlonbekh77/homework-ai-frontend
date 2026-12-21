/**
 * ArUco DICT_4X4_50 belgilari, ID 0-3: chap-tepa, o'ng-tepa, o'ng-past, chap-past.
 * Ichki 4x4 bitlar (1 = oq, 0 = qora), atrofida 1 katak qora chegara.
 * cv2.aruco.generateImageMarker bilan yaratilgan; backend/app/omr/sheet_layout.py dagi ARUCO_BITS
 * bilan bir xil. backend/app/omr/tests/test_sheet_layout.py ikkalasini cv2.aruco bilan tekshiradi.
 */
export const ARUCO_BITS: readonly (readonly (readonly (0 | 1)[])[])[] = [
  [[1, 0, 1, 1], [0, 1, 0, 1], [0, 0, 1, 1], [0, 0, 1, 0]],
  [[0, 0, 0, 0], [1, 1, 1, 1], [1, 0, 0, 1], [1, 0, 1, 0]],
  [[0, 0, 1, 1], [0, 0, 1, 1], [0, 0, 1, 0], [1, 1, 0, 1]],
  [[1, 0, 0, 1], [1, 0, 0, 1], [0, 1, 0, 0], [0, 1, 1, 0]],
];

/** Belgining 6x6 katagi (chegara bilan): true = qora */
export function markerCells(id: number): boolean[][] {
  const bits = ARUCO_BITS[id];
  return Array.from({ length: 6 }, (_, y) =>
    Array.from({ length: 6 }, (_, x) => (x === 0 || y === 0 || x === 5 || y === 5 ? true : bits[y - 1][x - 1] === 0)),
  );
}
