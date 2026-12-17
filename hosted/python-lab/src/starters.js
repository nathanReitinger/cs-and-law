// The four assignments from the class folder's starters/, bundled as text (see the "rules"
// in wrangler.jsonc). Each pair is NAME.py, the starter code, and NAME.txt: first line the
// title, second line a one-line subtitle, the rest the instructions. In filename order, as
// app.py's seed_assignments() loaded them.

import helloCode from "./starters/0_hello.py";
import helloNotes from "./starters/0_hello.txt";
import tableCode from "./starters/1_table.py";
import tableNotes from "./starters/1_table.txt";
import neuronCode from "./starters/2_neuron.py";
import neuronNotes from "./starters/2_neuron.txt";
import trainCode from "./starters/3_train.py";
import trainNotes from "./starters/3_train.txt";

export const STARTERS = [
  { stem: "0_hello", code: helloCode, notes: helloNotes },
  { stem: "1_table", code: tableCode, notes: tableNotes },
  { stem: "2_neuron", code: neuronCode, notes: neuronNotes },
  { stem: "3_train", code: trainCode, notes: trainNotes },
];
