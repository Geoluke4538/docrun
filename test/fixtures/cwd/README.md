# CWD fixture

<!-- docrun:cwd=pkg -->
<!-- docrun:name="Write from package dir" -->
```bash
pwd > ../cwd.txt
echo "from-pkg" > marker.txt
```

<!-- docrun:cwd=. -->
```bash
test -f pkg/marker.txt
grep -q "/pkg" cwd.txt
```
