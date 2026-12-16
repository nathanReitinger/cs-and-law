
# This is a sharing game, and it is fair. 
# Fairness means that each person gets the football for one round of the game. 
# A user can log in to determine whether it is their turn to possess the football. 


## output should look like this, with four users 
'''
Bob 0
Alice 1
Mallory 0
Jake 0

---------

Bob 0
Alice 0
Mallory 1
Jake 0

---------

Bob 0
Alice 0
Mallory 0
Jake 1

---------

Bob 1
Alice 0
Mallory 0
Jake 0

'''

'''
legal property: fiar allocation of resources

verifications:
- loop runs start to finish
- user state verifications 
- new user additions cause crash 
- whether different user names (long, short, numeric) cause crash 

--> did my verifications guarantee fairness? 

'''

DEBUG = False

def print_people(the_list):
	for item in the_list:
		icon = 0 
		has_football = item['value'] == 'football'
		if has_football == True:
			icon = 1
		print(item['name'], icon)


items = [
	
	{"index": 1, "value": "no_football", 'name': "Bob"},
	{"index": 2, "value": "football", 'name': "Alice"},
	{"index": 3, "value": "no_football", 'name': "Mallory"},
	{"index": 4, "value": "no_football", 'name': "Jake"},

]

print_people(items)


counter = 0

for item in items:
	if DEBUG: print("in loop", "checking out", item['index'])

	if item['value'] == 'football': 

		if DEBUG: print("this value has the football! Make the object pass the football", item['index'])


		## get the subsequent object
		current_item = item['index']
		current_name = item['name']
		next_item = (current_item + 1) % len(items)
		if DEBUG: print("this is the object that has the football", current_item)
		if DEBUG: print("this is the object that I want to have the football", next_item)

		## make a pass
		items[counter] = {'index': current_item, 'value': 'no_football', 'name': current_name}
		items[(counter + 1) % len(items)] = {'index': next_item, 'value': 'football', 'name': items[(counter + 1) % len(items)]['name']}

		print_people(items)


	else:
		if DEBUG: print("---nothing to do, this value does not have the football!")

	counter = counter + 1
	print("\n---------\n")



