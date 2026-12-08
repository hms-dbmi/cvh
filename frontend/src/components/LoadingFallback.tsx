import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";

/** A spinner centered in its container, while a page or viewer loads. */
export default function LoadingFallback() {
  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <CircularProgress />
    </Box>
  );
}
