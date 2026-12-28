# Prompt stripping fixture

```console
$ echo first > prompts.txt
$ echo second \
  >> prompts.txt
$ cat <<'EOF' >> prompts.txt
heredoc-line
EOF
$ cat prompts.txt
first
second
heredoc-line
```

```bash
$ echo prompted-bash >> prompts.txt
```
