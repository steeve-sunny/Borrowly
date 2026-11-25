# DevOpsGroupW

## Repository

https://gitlab.computing.dcu.ie/devops-group-w/devopsgroupw.git

## Names

- Daniil Dorofeyev – A00012726
- Garv Soni – A00052975
- Vladyslav Mytiuk – A00013378
- Eric Breviglieri dos Santos – A00082456
- Steeve Sunny – A00071924

## Roles

| Name | Role |
|---|---|
| Daniil Dorofeyev | Database Developer |
| Garv Soni | Backend Developer |
| Vladyslav Mytiuk | Backend Developer |
| Eric Breviglieri dos Santos | Frontend Developer |
| Steeve Sunny | DevOps Engineer |

## Contributions

**Garv Soni**  
Created the API handlers that are: items.js and itemService.js, Integrated everyone's work, responsible for making the prototype, task allocations and presentation slide creation.
Used ChatGpt for research and review for Understanding Node JS.

**Daniil Dorofeyev**  
Created the SQL database for, updated it for the two-step return in v2 and made sure it works with the items and loans code from the rest of the team. The schema can be run again without losing data. Added test data in the seed. Used Claude for SQL research and review.

**Vladyslav Mytiuk**  
Backend for requests, approvals, loans and two-step returns, plus the unit tests for them. Claude to get idea of the structure and rewiew.

**Steeve Sunny**  
I wrote the Dockerfile, Makefile(make, build, test, etc), docker-compose.yml, GitLab CI pipeline and fixed a CI failure, also tested that the data survives a restart and that a fresh clone runs.

**Eric Breviglieri dos Santos**  
Created the index.html, style.css and app.js. Used Claude for research and review.

## Our Service

How to run

    git clone https://gitlab.computing.dcu.ie/garv.soni2/devopsgroupw.git
    cd devopsgroupw
    make test
    make run

The prototype is served at http://localhost:3000 (override with `make run PORT=4000`). Requires make and python3.

## Run with Docker 
Requires make and Docker (with the Compose plugin).

    git clone https://gitlab.computing.dcu.ie/garv.soni2/devopsgroupw.git
    cd devopsgroupw
    make test    # builds the image and checks the site inside a container
    make run     # site at http://localhost:3000 (PORT=8080 make run to change)
    make clean   # removes containers and the database volume
