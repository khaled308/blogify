import app from "./app";
import { PORT } from "./config/constants";

app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
