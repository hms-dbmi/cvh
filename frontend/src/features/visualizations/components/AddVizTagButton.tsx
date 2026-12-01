import { zodResolver } from "@hookform/resolvers/zod";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import Stack from "@mui/material/Stack";
import TextField, { type TextFieldProps } from "@mui/material/TextField";
import { Tag, Trash } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo } from "react";
import {
  type UseControllerProps,
  useController,
  useFieldArray,
  useForm,
} from "react-hook-form";
import { z } from "zod";
import DialogButtonCopy from "@/components/DialogButtonCopy.tsx";
import type { components } from "@/types/schema.d.ts";
import { useTagVisualization } from "../api/useVisualizations.ts";

interface FormValues {
  tags: { tagKey: string; tagValue: string }[];
}

function FormTextField({
  name,
  control,
  maxLength,
  ...rest
}: UseControllerProps<FormValues> &
  Partial<TextFieldProps> & { maxLength: number }) {
  const { field, fieldState } = useController({
    name,
    control,
    rules: { required: true },
  });

  return (
    <TextField
      error={fieldState.error !== undefined}
      helperText={fieldState?.error?.message}
      {...field}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: { maxLength },
      }}
      size="small"
      {...rest}
    />
  );
}

const TagSchema = z.object({
  tagValue: z.string(),
  tagKey: z.string(),
});

const schema = z.object({ tags: z.array(TagSchema) });

export default function AddTagButton({
  visualizationId,
  visualization,
  closeMenu,
  open,
  setOpen,
}: {
  visualizationId: string;
  visualization: components["schemas"]["VisualizationSummaryOut"];
  closeMenu: () => void;
  setOpen: (o: boolean) => void;
  open: boolean;
}) {
  const initialTags = useMemo(
    () =>
      visualization.tags.reduce<{ tagKey: string; tagValue: string }[]>(
        (acc, { tag, key }) => {
          if (tag && key) {
            acc.push({ tagKey: key, tagValue: tag });
          }
          return acc;
        },
        [],
      ),
    [visualization.tags],
  );

  const { handleSubmit, control, reset } = useForm({
    defaultValues: {
      tags: initialTags.length ? initialTags : [{ tagKey: "", tagValue: "" }],
    },
    mode: "onChange",
    resolver: zodResolver(schema),
  });

  const { mutate } = useTagVisualization();

  const { fields, append, remove } = useFieldArray({
    control,
    name: "tags",
  });

  useEffect(() => {
    reset({ tags: initialTags });
  }, [reset, initialTags]);

  const onSubmit = useCallback(
    (formData: FormValues) => {
      const tags = formData?.tags;

      const tagsList = Object.values(tags)
        // The API trims and refuses blank tags; drop them here instead.
        .map((t) => ({
          tag: t.tagValue.trim(),
          key: t.tagKey.trim(),
        }))
        .filter(({ tag, key }) => tag.length && key.length);
      mutate({
        params: { path: { visualization_uuid: visualizationId } },
        body: { tags: tagsList },
      });
      setOpen(false);
    },
    [mutate, visualizationId, setOpen],
  );

  return (
    <DialogButtonCopy
      text={{
        button: (
          <>
            <ListItemIcon>
              <Tag size={24} color="#4E5A63" />
            </ListItemIcon>
            Edit Tags
          </>
        ),
        title: "Add and Edit Visualization Tags",
      }}
      onSubmit={handleSubmit(onSubmit)}
      isMenuItem
      isButton={false}
      onOpen={closeMenu}
      open={open}
      setOpen={setOpen}
      onClose={reset}
    >
      <Stack component="form" spacing={2} p={2}>
        {fields.map((_v, i) => (
          <Stack direction="row" spacing={1} key={_v.id}>
            <FormTextField
              name={`tags.${i}.tagKey`}
              label="Title"
              control={control}
              maxLength={50}
              placeholder="Tag title..."
            />
            <FormTextField
              name={`tags.${i}.tagValue`}
              label="Value"
              control={control}
              maxLength={255}
              placeholder="Tag value..."
            />
            <IconButton onClick={() => remove(i)}>
              <Trash size={24} color="#8A9EA8" />
            </IconButton>
          </Stack>
        ))}
        <Button onClick={() => append({ tagKey: "", tagValue: "" })}>
          Add Tag
        </Button>
      </Stack>
    </DialogButtonCopy>
  );
}
