# Env fixture

<!-- docrun:env DOCRUN_FIXTURE=alpha -->
<!-- docrun:env GREETING="hello world" -->
```bash
test "$DOCRUN_FIXTURE" = "alpha"
test "$GREETING" = "hello world"
printf '%s\n' "$GREETING" > env.txt
```
