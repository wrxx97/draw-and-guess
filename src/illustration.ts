export function drawLobbyIllustration(sketch: CanvasRenderingContext2D): void {
  sketch.lineCap = sketch.lineJoin = "round"
  function sketchLine(color: string, width: number, path: () => void) {
    sketch.strokeStyle = color
    sketch.lineWidth = width
    sketch.beginPath()
    path()
    sketch.stroke()
  }
  sketchLine("#333658", 6, () => {
    sketch.moveTo(320, 60)
    sketch.bezierCurveTo(299, 3, 243, 30, 286, 81)
    sketch.bezierCurveTo(216, 70, 226, 135, 286, 116)
    sketch.bezierCurveTo(254, 173, 317, 186, 324, 124)
    sketch.bezierCurveTo(357, 177, 401, 128, 350, 106)
    sketch.bezierCurveTo(417, 84, 385, 32, 342, 72)
    sketch.bezierCurveTo(360, 14, 320, 14, 320, 60)
  })
  sketchLine("#efaa26", 6, () => { sketch.ellipse(319, 93, 23, 20, -.25, 0, Math.PI * 2); })
  sketchLine("#268b65", 6, () => {
    sketch.moveTo(328, 129); sketch.quadraticCurveTo(354, 197, 331, 242)
    sketch.moveTo(343, 206); sketch.bezierCurveTo(315, 168, 276, 174, 267, 184)
    sketch.bezierCurveTo(281, 211, 322, 219, 343, 206)
    sketch.bezierCurveTo(365, 160, 389, 164, 414, 160)
    sketch.bezierCurveTo(413, 187, 384, 209, 343, 206)
  })
  sketchLine("#6860e3", 5, () => {
    sketch.moveTo(140, 62); sketch.lineTo(160, 70); sketch.lineTo(173, 54)
    sketch.lineTo(175, 75); sketch.lineTo(195, 82); sketch.lineTo(177, 91)
    sketch.lineTo(173, 113); sketch.lineTo(159, 95); sketch.lineTo(139, 98)
    sketch.lineTo(151, 82); sketch.closePath()
    sketch.moveTo(465, 55); sketch.lineTo(466, 82)
    sketch.moveTo(452, 68); sketch.lineTo(480, 68)
    sketch.moveTo(487, 120); sketch.lineTo(502, 128)
  })
  sketchLine("#e45c72", 5, () => {
    sketch.moveTo(148, 184); sketch.quadraticCurveTo(164, 163, 177, 183)
    sketch.quadraticCurveTo(188, 199, 207, 175)
    sketch.moveTo(448, 205); sketch.quadraticCurveTo(462, 215, 477, 197)
  })
}
