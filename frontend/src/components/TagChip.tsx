import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";

/**
 * A dataset or visualization tag: its key, then its value. Values can be
 * long (full cell type names), so the chip is capped and ends in "…", with
 * the whole tag on hover.
 */
export default function TagChip({
  tagKey,
  tag,
  size,
}: {
  tagKey?: string | null;
  tag: string;
  size?: "small" | "medium";
}) {
  return (
    <Chip
      title={tagKey ? `${tagKey}: ${tag}` : tag}
      size={size}
      sx={{
        maxWidth: 240,
        bgcolor: "grey.100",
        borderRadius: "12px",
        "& .MuiChip-label": { px: 1.25 },
      }}
      label={
        <>
          {tagKey && (
            <Typography
              variant="subtitle1"
              component="span"
              sx={{ fontSize: 12 }}
              marginRight={0.5}
            >
              {tagKey}
            </Typography>
          )}
          <Typography variant="body2" component="span" sx={{ fontSize: 12 }}>
            {tag}
          </Typography>
        </>
      }
    />
  );
}
