# Expect-fail fixture

<!-- docrun:expect-fail -->
<!-- docrun:name="Reject invalid input" -->
```bash
echo "expected failure" >&2
exit 3
```

```bash
echo "still running" > ok.txt
```
