Source: https://docs.followupboss.com/reference/deals-id-put

---
updatedAt: 2026-11-10T14:09:59.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /deals/:id

Update a deal.

> 🚧 Deals Custom Fields
>
> Any custom fields that have been created can also have their values updated via this method. For instance, if you had a custom field called "customField1", you could pass that in as an argument with an associated value in the body parameters for the POST request.
>
> You can see how this would appear with multiple custom fields in the sample response object.

> 🚧 Empty `userIds` Argument
>
> Sending a request with an empty `userIds` argument will create a deal that no agents can see. This may be intentional, depending on your use case, but note that agents will not be able to access the deal unless their user ID is explicitly included. Admins and owners can still see all deals.

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/deals/{id}": {
      "put": {
        "summary": "/deals/:id",
        "description": "Update a deal.",
        "operationId": "deals-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the deal.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "Name of the deal."
                  },
                  "stageId": {
                    "type": "integer",
                    "description": "The stage that this deal should be assigned to.",
                    "format": "int32"
                  },
                  "description": {
                    "type": "string",
                    "description": "Description of the deal."
                  },
                  "peopleIds": {
                    "type": "array",
                    "description": "A list of person ids that should be part of this deal.",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  },
                  "userIds": {
                    "type": "array",
                    "description": "A list of user ids that should be part of this deal.",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  },
                  "price": {
                    "type": "integer",
                    "description": "The price associated with this deal.",
                    "format": "int32"
                  },
                  "projectedCloseDate": {
                    "type": "string",
                    "description": "Projected close date of this deal.",
                    "format": "date"
                  },
                  "commissionValue": {
                    "type": "integer",
                    "description": "Commission value to assign to this deal.",
                    "format": "int32"
                  },
                  "agentCommision": {
                    "type": "integer",
                    "description": "Commission value for an agent split.",
                    "format": "int32"
                  },
                  "teamComission": {
                    "type": "integer",
                    "description": "Commission value for a team split.",
                    "format": "int32"
                  },
                  "earnestMoneyDueDate": {
                    "type": "string",
                    "description": "Earnest Money Due Date for this deal.",
                    "format": "date"
                  },
                  "mutualAcceptanceDate": {
                    "type": "string",
                    "description": "Mutual Acceptance Date for this deal.",
                    "format": "date"
                  },
                  "dueDiligenceDate": {
                    "type": "string",
                    "description": "Due Diligence Date for this deal.",
                    "format": "date"
                  },
                  "finalWalkThroughDate": {
                    "type": "string",
                    "description": "Final Walk Through Date for this deal.",
                    "format": "date"
                  },
                  "possessionDate": {
                    "type": "string",
                    "description": "Possession Date for this deal.",
                    "format": "date"
                  }
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n\t\"name\": \"New Deal\",\n\t\"stageId\": 2,\n  \"description\": \"The best deal\",\n  \"projectedCloseDate\": \"2001-01-02\",\n\t\"earnestMoneyDueDate\": \"2001-01-01T05:00:00.000Z\",\n  \"mutualAcceptanceDate\": \"2001-01-01T05:00:00.000Z\",\n  \"dueDiligenceDate\": \"2001-01-01T05:00:00.000Z\",\n  \"finalWalkThroughDate\": \"2001-01-01T05:00:00.000Z\",\n  \"possessionDate\": \"2001-01-01T05:00:00.000Z\",\n  \"price\": 30,\n  \"peopleIds\": [\n    2,\n    5,\n    6\n  ],\n  \"userIds\": [\n    208,\n    210\n  ],\n  \"customField1\": \"A sample custom field.\",\n  \"customField2\": \"2021-04-01T18:48:19Z\",\n  \"customField3\": 3,\n  \"customField4\": \"A sample dropdown selection.\",  \n  \"agentCommission\": 50,\n  \"teamCommission\": 50\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "name": {
                      "type": "string",
                      "example": "New Deal"
                    },
                    "stageId": {
                      "type": "integer",
                      "example": 2,
                      "default": 0
                    },
                    "description": {
                      "type": "string",
                      "example": "The best deal"
                    },
                    "projectedCloseDate": {
                      "type": "string",
                      "example": "2001-01-02"
                    },
                    "earnestMoneyDueDate": {
                      "type": "string",
                      "example": "2001-01-01T05:00:00.000Z"
                    },
                    "mutualAcceptanceDate": {
                      "type": "string",
                      "example": "2001-01-01T05:00:00.000Z"
                    },
                    "dueDiligenceDate": {
                      "type": "string",
                      "example": "2001-01-01T05:00:00.000Z"
                    },
                    "finalWalkThroughDate": {
                      "type": "string",
                      "example": "2001-01-01T05:00:00.000Z"
                    },
                    "possessionDate": {
                      "type": "string",
                      "example": "2001-01-01T05:00:00.000Z"
                    },
                    "price": {
                      "type": "integer",
                      "example": 30,
                      "default": 0
                    },
                    "peopleIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 2,
                        "default": 0
                      }
                    },
                    "userIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 208,
                        "default": 0
                      }
                    },
                    "customField1": {
                      "type": "string",
                      "example": "A sample custom field."
                    },
                    "customField2": {
                      "type": "string",
                      "example": "2021-04-01T18:48:19Z"
                    },
                    "customField3": {
                      "type": "integer",
                      "example": 3,
                      "default": 0
                    },
                    "customField4": {
                      "type": "string",
                      "example": "A sample dropdown selection."
                    },
                    "agentCommission": {
                      "type": "integer",
                      "example": 50,
                      "default": 0
                    },
                    "teamCommission": {
                      "type": "integer",
                      "example": 50,
                      "default": 0
                    }
                  }
                }
              }
            }
          },
          "400": {
            "description": "400",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
