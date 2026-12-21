import { Group, Ellipse, Rect, Text, Image as KonvaImage } from "react-konva";
import { tx } from "@/lib/games/gameText";
import { useGameImages } from "@/lib/games/useGameImages";

const HOPPER_IMAGES = { hopper: "/games/sentence/potion-rush/discard-hopper.webp" };
const HOPPER_WIDTH = 86;

export default function TrashPortal({ x, y }: { x: number; y: number }) {
  const { images } = useGameImages(HOPPER_IMAGES);
  const hopper = images.hopper;
  const height = hopper ? Math.min(90, HOPPER_WIDTH * hopper.height / hopper.width) : 70;
  const width = hopper ? height * hopper.width / hopper.height : HOPPER_WIDTH;

  return (
    <Group x={x} y={y} listening={false}>
      <Ellipse y={height / 2 - 3} radiusX={42} radiusY={10} fill="#142326" opacity={0.55} />
      {hopper ? (
        <KonvaImage image={hopper} x={-width / 2} y={-height / 2} width={width} height={height} />
      ) : (
        <Rect x={-40} y={-35} width={80} height={70} cornerRadius={14} fill="#284348" stroke="#a57942" strokeWidth={2} />
      )}
      <Rect x={-33} y={height / 2 - 15} width={66} height={22} cornerRadius={6} fill="#2d2721" stroke="#b98b50" />
      <Text
        text={tx("TRASH")}
        width={66}
        x={-33}
        y={height / 2 - 12}
        align="center"
        fontSize={15}
        fontStyle="bold"
        fill="#fff0ce"
      />
    </Group>
  );
}
