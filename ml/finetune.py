"""
M0, owned-model side: LoRA fine-tune a small open model on the synthetic support-ticket data and generate
its answers for the 300-item eval. Runs on a free Google Colab T4 (or any CUDA GPU); `--cpu-test` runs a tiny
smoke test on CPU.

Grading happens in TypeScript (`npm run m0 -- import ...`) with the SAME grader used for the frontier model, so
both sides are scored identically. This script only produces outputs + timing, and never invents numbers.

Outputs (in --out):
  outputs_base.jsonl    untuned base model answers   (if --eval-base)
  outputs_owned.jsonl   fine-tuned model answers
  run_meta.json         hardware, versions, hyperparameters, train time, throughput
  adapter/              the LoRA adapter: the weights you own (Apache-2.0 base licence for Qwen3)
"""
import argparse, json, math, os, platform, random, time

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, get_linear_schedule_with_warmup
from peft import LoraConfig, get_peft_model

p = argparse.ArgumentParser()
p.add_argument("--model", default="Qwen/Qwen3-4B-Instruct-2507")
p.add_argument("--train", default="data/train.jsonl")
p.add_argument("--eval", default="data/eval.jsonl")
p.add_argument("--out", default="m0_out")
p.add_argument("--epochs", type=float, default=2)
p.add_argument("--lr", type=float, default=2e-4)
p.add_argument("--lora-r", type=int, default=16)
p.add_argument("--batch", type=int, default=4)
p.add_argument("--grad-accum", type=int, default=4)
p.add_argument("--max-len", type=int, default=768)
p.add_argument("--gen-batch", type=int, default=16)
p.add_argument("--max-new-tokens", type=int, default=160)
p.add_argument("--limit-train", type=int, default=0)
p.add_argument("--limit-eval", type=int, default=0)
p.add_argument("--eval-base", action="store_true", help="also generate answers with the untuned base model")
p.add_argument("--dtype", default="auto", choices=["auto", "float16", "bfloat16", "float32"])
p.add_argument("--cpu-test", action="store_true", help="tiny CPU smoke test (few examples, few steps)")
p.add_argument("--seed", type=int, default=42)
a = p.parse_args()

random.seed(a.seed); torch.manual_seed(a.seed)
if not torch.cuda.is_available() and not a.cpu_test:
    raise SystemExit("No GPU found. In Colab: Runtime -> Change runtime type -> T4 GPU -> Save, then run again. "
                     "(Running the full job on CPU would take many hours; use --cpu-test only for a smoke test.)")
cuda = torch.cuda.is_available() and not a.cpu_test
dev = "cuda" if cuda else "cpu"
if a.dtype == "auto":
    # native bf16 needs compute capability >= 8.0 (A100/L4/H100). A T4 (7.5) may *report* bf16 support but emulates
    # it slowly (a 2-epoch run took 2.5 h), so use fp16 + GradScaler there.
    dtype = (torch.bfloat16 if torch.cuda.get_device_capability(0)[0] >= 8 else torch.float16) if cuda else torch.float32
else:
    dtype = getattr(torch, a.dtype)
use_scaler = cuda and dtype == torch.float16
os.makedirs(a.out, exist_ok=True)

def load_jsonl(path, limit):
    rows = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    return rows[:limit] if limit else rows

train_rows = load_jsonl(a.train, a.limit_train or (24 if a.cpu_test else 0))
eval_rows = load_jsonl(a.eval, a.limit_eval or (6 if a.cpu_test else 0))
print(f"device={dev} dtype={dtype} train={len(train_rows)} eval={len(eval_rows)} model={a.model}", flush=True)

tok = AutoTokenizer.from_pretrained(a.model)
if tok.pad_token is None:
    tok.pad_token = tok.eos_token
model = AutoModelForCausalLM.from_pretrained(a.model, dtype=dtype).to(dev)
model.config.use_cache = False

def prompt_text(messages):
    msgs = [m for m in messages if m["role"] != "assistant"]
    # enable_thinking=False: the same plain-answer format for training and eval (ignored by templates without it)
    return tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True, enable_thinking=False)

@torch.no_grad()
def generate_all(m, rows, path, label):
    m.eval(); m.config.use_cache = True
    tok.padding_side = "left"
    out, t_all = [], time.time()
    gen_tokens = 0
    for i in range(0, len(rows), a.gen_batch):
        batch = rows[i:i + a.gen_batch]
        texts = [prompt_text(r["messages"]) for r in batch]
        enc = tok(texts, return_tensors="pt", padding=True, add_special_tokens=False).to(dev)
        t0 = time.time()
        g = m.generate(**enc, max_new_tokens=a.max_new_tokens, do_sample=False, pad_token_id=tok.pad_token_id)
        if cuda: torch.cuda.synchronize()
        dt_ms = int((time.time() - t0) * 1000)
        for j, r in enumerate(batch):
            new = g[j, enc["input_ids"].shape[1]:]
            n_new = int((new != tok.pad_token_id).sum())
            gen_tokens += n_new
            out.append({
                "id": r["id"], "output": tok.decode(new, skip_special_tokens=True).strip(),
                # every request in a batch waited for the whole batch: that is its latency at this batch size
                "latency_ms": dt_ms, "prompt_tokens": int(enc["attention_mask"][j].sum()), "completion_tokens": n_new,
            })
        print(f"[{label}] {min(i + a.gen_batch, len(rows))}/{len(rows)}  batch {dt_ms} ms", flush=True)
    wall = time.time() - t_all
    with open(path, "w", encoding="utf-8") as f:
        for o in out: f.write(json.dumps(o) + "\n")
    m.config.use_cache = False
    return {"items": len(rows), "wall_s": round(wall, 2), "items_per_s": round(len(rows) / wall, 3), "gen_tokens_per_s": round(gen_tokens / wall, 1), "gen_batch": a.gen_batch}

meta = {
    "model": a.model, "device": dev, "dtype": str(dtype), "gpu": torch.cuda.get_device_name(0) if cuda else platform.processor() or "cpu",
    "torch": torch.__version__, "transformers": __import__("transformers").__version__, "peft": __import__("peft").__version__,
    "hyperparams": {k: v for k, v in vars(a).items() if k not in ("train", "eval", "out")},
    "n_train": len(train_rows), "n_eval": len(eval_rows), "cpu_test": a.cpu_test,
}

if a.eval_base:
    meta["base_generation"] = generate_all(model, eval_rows, os.path.join(a.out, "outputs_base.jsonl"), "base")

# ── LoRA SFT: loss only on the assistant answer ───────────────────────────────
model.gradient_checkpointing_enable()
model.enable_input_require_grads()
lcfg = LoraConfig(r=a.lora_r, lora_alpha=2 * a.lora_r, lora_dropout=0.05, task_type="CAUSAL_LM",
                  target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"])
model = get_peft_model(model, lcfg)
for n, prm in model.named_parameters():  # adapters in fp32 for stable fp16 training
    if prm.requires_grad: prm.data = prm.data.float()
model.print_trainable_parameters()

examples = []
for r in train_rows:
    target = next(m["content"] for m in r["messages"] if m["role"] == "assistant")
    p_ids = tok(prompt_text(r["messages"]), add_special_tokens=False)["input_ids"]
    t_ids = tok(target + tok.eos_token, add_special_tokens=False)["input_ids"]
    ids = (p_ids + t_ids)[: a.max_len]
    labels = ([-100] * len(p_ids) + t_ids)[: a.max_len]
    examples.append((ids, labels))

steps_per_epoch = math.ceil(len(examples) / (a.batch * a.grad_accum))
total_steps = 2 if a.cpu_test else max(1, int(steps_per_epoch * a.epochs))
opt = torch.optim.AdamW([q for q in model.parameters() if q.requires_grad], lr=a.lr, weight_decay=0.0)
sched = get_linear_schedule_with_warmup(opt, int(0.05 * total_steps), total_steps)
scaler = torch.amp.GradScaler("cuda") if use_scaler else None
model.train(); tok.padding_side = "right"

def batches():
    while True:
        idx = list(range(len(examples))); random.shuffle(idx)
        for i in range(0, len(idx), a.batch):
            chunk = [examples[k] for k in idx[i:i + a.batch]]
            L = max(len(x[0]) for x in chunk)
            ids = torch.full((len(chunk), L), tok.pad_token_id); lab = torch.full((len(chunk), L), -100); att = torch.zeros((len(chunk), L), dtype=torch.long)
            for j, (x, y) in enumerate(chunk):
                ids[j, :len(x)] = torch.tensor(x); lab[j, :len(y)] = torch.tensor(y); att[j, :len(x)] = 1
            yield ids.to(dev), lab.to(dev), att.to(dev)

it, t0, step, losses = batches(), time.time(), 0, []
print(f"training: {total_steps} optimizer steps ({steps_per_epoch}/epoch), effective batch {a.batch * a.grad_accum}", flush=True)
while step < total_steps:
    for _ in range(a.grad_accum):
        ids, lab, att = next(it)
        with torch.autocast(device_type="cuda", dtype=dtype, enabled=cuda and dtype != torch.float32):
            loss = model(input_ids=ids, attention_mask=att, labels=lab).loss / a.grad_accum
        (scaler.scale(loss) if scaler else loss).backward()
        step_loss = (step_loss if _ else 0.0) + loss.item()
    if scaler:
        scaler.unscale_(opt); torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0); scaler.step(opt); scaler.update()
    else:
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0); opt.step()
    sched.step(); opt.zero_grad(set_to_none=True); step += 1; losses.append(step_loss)
    if step % 10 == 0 or step == total_steps:
        print(f"step {step}/{total_steps} loss {sum(losses[-10:]) / len(losses[-10:]):.4f} {time.time() - t0:.0f}s", flush=True)
meta["train_s"] = round(time.time() - t0, 1); meta["optimizer_steps"] = total_steps; meta["loss_first"] = round(losses[0], 4); meta["loss_last10"] = round(sum(losses[-10:]) / len(losses[-10:]), 4)
if cuda: meta["peak_mem_gb"] = round(torch.cuda.max_memory_allocated() / 1e9, 2)

model.save_pretrained(os.path.join(a.out, "adapter")); tok.save_pretrained(os.path.join(a.out, "adapter"))
meta["owned_generation"] = generate_all(model, eval_rows, os.path.join(a.out, "outputs_owned.jsonl"), "owned")
json.dump(meta, open(os.path.join(a.out, "run_meta.json"), "w"), indent=2)
print("done →", a.out, flush=True)
