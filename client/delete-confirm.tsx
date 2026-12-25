import { MenuCard, MenuItem, MenuNote } from "./controls";
import { deleteQuestion } from "./groups";

/** The second page of a group's or Space's Delete, when it holds something. */
export function DeleteConfirm({
  name,
  held,
  onDelete,
  back,
}: {
  name: string;
  held: readonly string[];
  onDelete: () => void;
  back: () => void;
}) {
  return (
    <MenuCard title={name}>
      <MenuNote text={deleteQuestion(name, held)} />
      <MenuItem icon="Trash2" label="Delete" destructive onPress={onDelete} />
      <MenuItem icon="X" label="Keep" onPress={back} />
    </MenuCard>
  );
}
