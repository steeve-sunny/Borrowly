#Names

Daniil Dorofeyev A00012726
Garv Soni A00052975
Vladyslav Mytiuk A00013378
Eric Breviglieri dos Santos A00082456 
Steeve Sunny A00071924 

#URL

https://gitlab.computing.dcu.ie/garv.soni2/devopsgroupw.git

#Meeting

#Rules

#Roles
Daniil Dorofeyev - Containers
Garv Soni - App
Vladyslav Mytiuk - Tests/CI
Eric Breviglieri dos Santos - Docs/demo 
Steeve Sunny - Automation



#Our Service

#How to run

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
